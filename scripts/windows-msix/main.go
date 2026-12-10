// MSIX / zip entry point. Starts the packaged PianoSmith server, opens the browser,
// then runs the system-tray companion (Open / Start with Windows / About / Quit).
//go:build windows

package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

const (
	errLogName        = "PianoSmith-msix-launcher.log"
	instanceMutexName = `Local\PianoSmith-Server`
	defaultHTTPPort   = 5173
	portTries         = 30
	trayPs1Name       = "PianoSmith-Tray.ps1"
)

var envPortRe = regexp.MustCompile(`(?m)^\s*PORT\s*=\s*(\d+)\s*$`)

func showMsg(title, text string) {
	user32 := syscall.NewLazyDLL("user32.dll")
	messageBox := user32.NewProc("MessageBoxW")
	t, err := syscall.UTF16PtrFromString(title)
	if err != nil {
		return
	}
	m, err := syscall.UTF16PtrFromString(text)
	if err != nil {
		return
	}
	messageBox.Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0)
}

func localAppData() string {
	d := os.Getenv("LOCALAPPDATA")
	if d == "" {
		return os.TempDir()
	}
	return d
}

func dataDir() string {
	return filepath.Join(localAppData(), "PianoSmith")
}

func appendErrorLog(section, body string) {
	dir := dataDir()
	_ = os.MkdirAll(dir, 0755)
	f, err := os.OpenFile(filepath.Join(dir, errLogName), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0644)
	if err != nil {
		return
	}
	defer f.Close()
	ts := time.Now().Format(time.RFC3339)
	_, _ = fmt.Fprintf(f, "==== %s ====\n[%s]\n%s\n\n", ts, section, body)
}

func packageDir() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		exe = resolved
	}
	return filepath.Dir(exe), nil
}

func trySingleInstance() (release func(), ok bool) {
	kernel32 := syscall.NewLazyDLL("kernel32.dll")
	createMutex := kernel32.NewProc("CreateMutexW")
	closeHandle := kernel32.NewProc("CloseHandle")
	setLastError := kernel32.NewProc("SetLastError")
	name, err := syscall.UTF16PtrFromString(instanceMutexName)
	if err != nil {
		return nil, false
	}
	_, _, _ = setLastError.Call(0)
	handle, _, lastErr := createMutex.Call(0, 0, uintptr(unsafe.Pointer(name)))
	if handle == 0 {
		return nil, false
	}
	const errorAlreadyExists = syscall.Errno(183)
	if lastErr == errorAlreadyExists {
		_, _, _ = closeHandle.Call(handle)
		return nil, false
	}
	return func() { _, _, _ = closeHandle.Call(handle) }, true
}

func readEnvFile(dir string) map[string]string {
	out := map[string]string{}
	for _, name := range []string{"PianoSmith.env", ".env"} {
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			continue
		}
		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			parts := strings.SplitN(line, "=", 2)
			if len(parts) != 2 {
				continue
			}
			key := strings.TrimSpace(parts[0])
			val := strings.TrimSpace(parts[1])
			if key != "" {
				out[key] = val
			}
		}
		break
	}
	return out
}

func readPreferredPort(dir string, fileEnv map[string]string) int {
	if port := strings.TrimSpace(fileEnv["PORT"]); port != "" {
		if n, err := strconv.Atoi(port); err == nil && n > 0 {
			return n
		}
	}
	for _, name := range []string{"PianoSmith.env", ".env"} {
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			continue
		}
		m := envPortRe.FindSubmatch(data)
		if len(m) == 2 {
			if n, err := strconv.Atoi(string(m[1])); err == nil && n > 0 {
				return n
			}
		}
	}
	if envPort := strings.TrimSpace(os.Getenv("PORT")); envPort != "" {
		if n, err := strconv.Atoi(envPort); err == nil && n > 0 {
			return n
		}
	}
	return defaultHTTPPort
}

func isPianoSmith(port int) bool {
	client := &http.Client{Timeout: 800 * time.Millisecond}
	resp, err := client.Get(fmt.Sprintf("http://127.0.0.1:%d/api/health", port))
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return false
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if err != nil {
		return false
	}
	var payload struct {
		OK  bool   `json:"ok"`
		App string `json:"app"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return false
	}
	return payload.OK && payload.App == "pianosmith"
}

func findPianoSmithPort(preferred int) int {
	for i := 0; i < portTries; i++ {
		port := preferred + i
		if isPianoSmith(port) {
			return port
		}
	}
	return 0
}

func waitForPianoSmith(preferred int, timeout time.Duration) int {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if port := findPianoSmithPort(preferred); port != 0 {
			return port
		}
		time.Sleep(250 * time.Millisecond)
	}
	return findPianoSmithPort(preferred)
}

func findListeningPID(port int) int {
	script := fmt.Sprintf(
		"$c = Get-NetTCPConnection -LocalPort %d -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { $c.OwningProcess; exit 0 }; netstat -ano -p tcp 2>$null | ForEach-Object { if ($_ -match 'LISTENING' -and $_ -match ':%d\\s+' -and $_ -match '(\\d+)\\s*$') { $Matches[1]; break } }",
		port, port,
	)
	out, err := exec.Command("powershell.exe", "-NoProfile", "-Command", script).Output()
	if err != nil {
		return 0
	}
	var pid int
	if _, err := fmt.Sscanf(strings.TrimSpace(string(out)), "%d", &pid); err != nil || pid <= 0 {
		return 0
	}
	return pid
}

func findServerExe(dir string) string {
	for _, name := range []string{
		"pianosmith-win-x64.exe",
		"pianosmith-node18-win-x64.exe",
		"pianosmith.exe",
		"PianoSmith-Server.exe",
	} {
		candidate := filepath.Join(dir, name)
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}
	return ""
}

func startServer(dir string, fileEnv map[string]string, preferred int) (*exec.Cmd, error) {
	exe := findServerExe(dir)
	if exe == "" {
		return nil, fmt.Errorf("server executable not found in %s", dir)
	}
	cmd := exec.Command(exe)
	cmd.Dir = dir
	env := os.Environ()
	env = append(env, "NODE_ENV=production")
	for key, val := range fileEnv {
		env = append(env, key+"="+val)
	}
	if _, ok := fileEnv["PORT"]; !ok {
		env = append(env, fmt.Sprintf("PORT=%d", preferred))
	}
	cmd.Env = env
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: 0x08000000, // CREATE_NO_WINDOW
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	return cmd, nil
}

func openBrowser(url string) {
	cmd := exec.Command("cmd", "/c", "start", "", url)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	_ = cmd.Start()
}

func runTray(dir string, env []string) error {
	ps1 := filepath.Join(dir, trayPs1Name)
	if _, err := os.Stat(ps1); err != nil {
		return fmt.Errorf("missing %s in %s", trayPs1Name, dir)
	}
	cmd := exec.Command(
		"powershell.exe",
		"-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", ps1,
	)
	cmd.Dir = dir
	cmd.Env = env
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	var stderr, stdout bytes.Buffer
	cmd.Stderr = &stderr
	cmd.Stdout = &stdout
	if err := cmd.Run(); err != nil {
		detail := stderr.String() + stdout.String()
		if detail != "" {
			return fmt.Errorf("%w\nSTDERR/STDOUT:\n%s", err, detail)
		}
		return err
	}
	return nil
}

func main() {
	dir, err := packageDir()
	if err != nil {
		showMsg("PianoSmith", "Could not locate the installed package:\n"+err.Error())
		return
	}

	if err := os.MkdirAll(dataDir(), 0755); err != nil {
		showMsg("PianoSmith", "Could not create data folder:\n"+err.Error())
		return
	}

	fileEnv := readEnvFile(dir)
	preferred := readPreferredPort(dir, fileEnv)

	release, ok := trySingleInstance()
	if !ok {
		if port := findPianoSmithPort(preferred); port != 0 {
			openBrowser(fmt.Sprintf("http://127.0.0.1:%d/", port))
		}
		return
	}
	defer release()

	env := os.Environ()
	env = append(env, "PIANOSMITH_PACKAGE_DIR="+dir)

	var server *exec.Cmd
	var serverPID int
	port := findPianoSmithPort(preferred)
	if port != 0 {
		serverPID = findListeningPID(port)
	} else {
		server, err = startServer(dir, fileEnv, preferred)
		if err != nil {
			appendErrorLog("Server process", err.Error())
			showMsg("PianoSmith", "Could not start server:\n"+err.Error()+
				"\n\nDetails:\n"+filepath.Join(dataDir(), errLogName))
			return
		}
		serverPID = server.Process.Pid
		defer func() {
			if server != nil && server.Process != nil {
				_ = server.Process.Kill()
			}
		}()
		port = waitForPianoSmith(preferred, 25*time.Second)
		if port == 0 {
			appendErrorLog("Server port", "Timed out waiting for PianoSmith /api/health")
			showMsg("PianoSmith", "Server started but did not become ready on a free port.")
			return
		}
	}

	env = append(env, fmt.Sprintf("PIANOSMITH_PORT=%d", port))
	if serverPID > 0 {
		env = append(env, fmt.Sprintf("PIANOSMITH_SERVER_PID=%d", serverPID))
	}

	openBrowser(fmt.Sprintf("http://127.0.0.1:%d/", port))

	if err := runTray(dir, env); err != nil {
		appendErrorLog("Tray launcher", err.Error())
		// Tray missing (older zip) — keep the server alive until it exits.
		if server != nil {
			_ = server.Wait()
			return
		}
		showMsg("PianoSmith", "Could not start the tray launcher.\n\n"+err.Error()+
			"\n\nDetails:\n"+filepath.Join(dataDir(), errLogName))
	}
}

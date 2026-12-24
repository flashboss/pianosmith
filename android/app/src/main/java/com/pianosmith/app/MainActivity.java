package com.pianosmith.app;

import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

/**
 * Receives ACTION_SEND shares (YouTube, Spotify, browsers, …) and forwards the
 * text/URL into the WebView as a {@code pianosmithShare} event.
 */
public class MainActivity extends BridgeActivity {
  private String pendingShareText;
  private final Handler handler = new Handler(Looper.getMainLooper());
  private int deliverAttempts;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    configureSystemBars();
    captureShare(getIntent());
    scheduleDeliverShare();
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) hideHonorStatusBar();
  }

  /**
   * Android 15+ draws the WebView under the status bar. Keep the piano clear of
   * the system bars, and hide Honor's landscape status bar: MagicOS often
   * flattens the clock and network icons there.
   */
  private void configureSystemBars() {
    View content = findViewById(android.R.id.content);
    if (content != null) {
      content.setBackgroundColor(Color.BLACK);
      ViewCompat.setOnApplyWindowInsetsListener(
          content,
          (view, insets) -> {
            if (Build.VERSION.SDK_INT < 35) {
              view.setPadding(0, 0, 0, 0);
              return insets;
            }
            Insets bars =
                insets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
          });
      ViewCompat.requestApplyInsets(content);
    }
    hideHonorStatusBar();
  }

  private void hideHonorStatusBar() {
    if (!isHonorFamily()) return;
    WindowInsetsControllerCompat controller =
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
    controller.setSystemBarsBehavior(
        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    controller.hide(WindowInsetsCompat.Type.statusBars());
  }

  private static boolean isHonorFamily() {
    String manufacturer = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
    String brand = Build.BRAND == null ? "" : Build.BRAND;
    return manufacturer.equalsIgnoreCase("HONOR")
        || brand.equalsIgnoreCase("HONOR")
        || manufacturer.equalsIgnoreCase("HUAWEI")
        || brand.equalsIgnoreCase("HUAWEI");
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    captureShare(intent);
    scheduleDeliverShare();
  }

  private void captureShare(Intent intent) {
    if (intent == null) return;
    if (!Intent.ACTION_SEND.equals(intent.getAction())) return;
    String type = intent.getType();
    if (type == null || !type.startsWith("text/")) return;
    String shared = intent.getStringExtra(Intent.EXTRA_TEXT);
    if (shared == null) return;
    shared = shared.trim();
    if (shared.isEmpty()) return;
    pendingShareText = shared;
    intent.removeExtra(Intent.EXTRA_TEXT);
  }

  private void scheduleDeliverShare() {
    if (pendingShareText == null) return;
    deliverAttempts = 0;
    handler.post(this::tryDeliverShare);
  }

  private void tryDeliverShare() {
    if (pendingShareText == null) return;
    if (getBridge() == null || getBridge().getWebView() == null) {
      retryDeliver();
      return;
    }
    try {
      JSONObject detail = new JSONObject();
      detail.put("text", pendingShareText);
      String payload = detail.toString();
      String js =
          "(function(){var d="
              + payload
              + ";window.__pianosmithShare=d;"
              + "window.dispatchEvent(new CustomEvent('pianosmithShare',{detail:d}));})();";
      getBridge()
          .eval(
              js,
              value -> {
                pendingShareText = null;
              });
    } catch (Exception error) {
      retryDeliver();
    }
  }

  private void retryDeliver() {
    if (deliverAttempts++ < 50) {
      handler.postDelayed(this::tryDeliverShare, 100);
    }
  }
}

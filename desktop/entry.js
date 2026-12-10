#!/usr/bin/env node
'use strict'

/**
 * pkg entry point (CommonJS). Boots the production server bundle from the snapshot.
 * Dynamic import() of ESM is broken under pkg ("Invalid host defined options");
 * see scripts/bundle-desktop-server.cjs.
 */
process.env.NODE_ENV = 'production'

const path = require('path')

const snapshotRoot = path.join(__dirname, '..')
if (!process.env.PIANOSMITH_ROOT) {
  process.env.PIANOSMITH_ROOT = snapshotRoot
}

require('./server.bundle.js')

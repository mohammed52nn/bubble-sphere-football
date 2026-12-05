// Only the test API is needed: loading Bun runtime globals changes DOM fetch
// and makes browser/Worker-compatible fetch wrappers incorrectly require preconnect.
/// <reference path="../node_modules/bun-types/test.d.ts" />
// A tap on the Force Touch trackpad, for the web app's snapping (a door or
// window landing on a wall). Built by scripts/build.mjs on macOS into
// dist/haptic.node, a universal (arm64 + x86_64) Node-API module, so it loads
// in any Electron version. Exports perform(kind?: "alignment" | "levelChange" | "generic").
// macOS only plays it while a finger is on the trackpad, and not at all with a
// mouse or an older trackpad; then it quietly does nothing.
#import <AppKit/AppKit.h>
#include <node_api.h>
#include <string.h>

static napi_value Perform(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok) return NULL;
  NSHapticFeedbackPattern pattern = NSHapticFeedbackPatternAlignment;
  char kind[32] = {0};
  size_t len = 0;
  if (argc >= 1 && napi_get_value_string_utf8(env, argv[0], kind, sizeof kind, &len) == napi_ok) {
    if (strcmp(kind, "levelChange") == 0) pattern = NSHapticFeedbackPatternLevelChange;
    else if (strcmp(kind, "generic") == 0) pattern = NSHapticFeedbackPatternGeneric;
  }
  [[NSHapticFeedbackManager defaultPerformer] performFeedbackPattern:pattern performanceTime:NSHapticFeedbackPerformanceTimeNow];
  return NULL;
}

NAPI_MODULE_INIT() {
  napi_value fn;
  if (napi_create_function(env, "perform", NAPI_AUTO_LENGTH, Perform, NULL, &fn) == napi_ok) napi_set_named_property(env, exports, "perform", fn);
  return exports;
}

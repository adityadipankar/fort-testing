import { useFocusEffect } from "expo-router";
import * as ScreenOrientation from "expo-screen-orientation";
import { useCallback } from "react";
import { Platform } from "react-native";

/**
 * Rigg Survey is portrait everywhere except the sketch canvas, where the
 * extra width helps (decided with Aditya, 2026-12-21). The app starts locked
 * to portrait (the expo-screen-orientation plugin's initialOrientation); a
 * screen that calls this lets the phone turn while it is in front, and puts
 * the lock back when it leaves.
 */
export function useLandscapeAllowed() {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "web") return;
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.DEFAULT).catch(() => {});
      return () => {
        void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      };
    }, []),
  );
}

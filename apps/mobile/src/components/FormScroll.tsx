import { useRef, type ComponentRef } from "react";
import { ScrollView, TextInput, type ScrollViewProps } from "react-native";
import { offsetToReveal } from "../lib/formScroll";
import { space } from "../theme";

/** The browser build of React Native only has the older name for this; it gives the same thing there. */
function focusedInput(): ReturnType<typeof TextInput.State.currentlyFocusedInput> {
  const state = TextInput.State;
  if (state.currentlyFocusedInput) return state.currentlyFocusedInput();
  return state.currentlyFocusedField() as unknown as ReturnType<typeof state.currentlyFocusedInput>;
}

/**
 * A ScrollView that keeps the field being typed in where it can be seen: when the keyboard makes
 * the view shorter, when another field is picked, and as a note grows. For use inside a
 * KeyboardAvoidingView; a whole screen can use ScrollView's automaticallyAdjustKeyboardInsets,
 * which only works on iOS, so on Android it needs a KeyboardAvoidingView too.
 */
export function FormScroll(props: ScrollViewProps) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const at = useRef({ offset: 0, view: 0, content: 0 });
  const reveal = () => {
    const input = focusedInput();
    const inner = scroll.current?.getInnerViewRef();
    if (!input || !inner) return;
    input.measureLayout(
      inner,
      (_x, y, _w, h) => {
        const { offset, view, content } = at.current;
        const to = offsetToReveal(offset, view, content, y, y + h, space[5]);
        if (Math.abs(to - offset) > 1) scroll.current?.scrollTo({ y: to, animated: true });
      },
      () => {}, // the field is in another sheet
    );
  };
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      {...props}
      ref={scroll}
      onScroll={(e) => {
        at.current.offset = e.nativeEvent.contentOffset.y;
      }}
      onLayout={(e) => {
        at.current.view = e.nativeEvent.layout.height;
        reveal();
      }}
      onContentSizeChange={(_w, h) => {
        at.current.content = h;
        reveal();
      }}
      onFocus={reveal}
    />
  );
}

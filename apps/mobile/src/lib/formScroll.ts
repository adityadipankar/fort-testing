/**
 * Where to scroll so a field from `top` to `bottom` (in the content) is in view with `margin` clear
 * around it, moving no further than needed. A field taller than the view shows its end, where typing happens.
 */
export function offsetToReveal(offset: number, view: number, content: number, top: number, bottom: number, margin: number): number {
  const least = bottom + margin - view;
  const most = top - margin;
  const to = least > most ? least : Math.min(Math.max(offset, least), most);
  return Math.max(0, Math.min(to, content - view));
}

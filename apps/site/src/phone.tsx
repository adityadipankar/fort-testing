/** A phone whose screen moves: a page of its own (public/*.html), the same 412 x 844. */
export function PhoneLoop({ src, title }: { src: string; title: string }) {
  return (
    <span className="device">
      <span className="device-screen">
        <iframe src={src} title={title} loading="lazy" tabIndex={-1} inert />
      </span>
    </span>
  );
}

/** Where a small control is on a screen, in percent of the screen. */
export type Mark = { x: number; y: number; w: number; h: number };

/**
 * A phone screen, whole, in the site's plain device outline (.device): a
 * phone, but no make of phone. The screens are 412 x 844, saved at three times
 * that. `mark` rings one small control, so nothing has to be cropped.
 */
export const PHONE = { w: 412, h: 844 } as const;
export function Phone({ src, alt, eager = false, mark }: { src: string; alt: string; eager?: boolean; mark?: Mark }) {
  return (
    <span className="device">
      <span className="device-screen">
        <img src={src} alt={alt} width={PHONE.w} height={PHONE.h} loading={eager ? "eager" : "lazy"} decoding="async" />
        {mark ? <i className="device-mark" aria-hidden="true" style={{ left: `${mark.x}%`, top: `${mark.y}%`, width: `${mark.w}%`, height: `${mark.h}%` }} /> : null}
      </span>
    </span>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { brand } from "../shared/brand";
import { cleanSmsPhone, inviteQrSvg, inviteShareBody, inviteSmsHref } from "../shared/qr";

/** Compact branded header: the existing CircleWorthy app icon plus the wordmark. */
export function InviteBrand({ label }: { label?: string }) {
  return (
    <div className="invite-brand" data-testid="invite-brand">
      <img className="invite-brand-logo" src="/icon-192.png" alt={`${brand.name} logo`} width={32} height={32} />
      <span className="invite-brand-name">{brand.name}</span>
      {label && <span className="invite-brand-label">{label}</span>}
    </div>
  );
}

/**
 * Make sure a link shown, copied, texted, shared, or encoded in the QR code always
 * points at the site the person is actually using. Relative paths get the current
 * origin, and a localhost link returned by a misconfigured server is rewritten to
 * the live origin when the app is not running on localhost.
 */
export function liveLinkUrl(url: string) {
  if (typeof window === "undefined" || !url) return url;
  const here = window.location.origin;
  const isLocal = (host: string) => /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(host);
  try {
    const parsed = new URL(url, here);
    const relative = !/^[a-z][a-z0-9+.-]*:/i.test(url.trim());
    if (relative || (!isLocal(window.location.hostname) && isLocal(parsed.hostname))) {
      return here + parsed.pathname + parsed.search + parsed.hash;
    }
    return url;
  } catch {
    return url;
  }
}

export function InviteLink({
  url,
  message,
  urlTestId,
  initialPhone = "",
}: {
  url: string;
  message?: string;
  urlTestId?: string;
  initialPhone?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState(initialPhone);
  const frame = useRef<HTMLDivElement>(null);
  const liveUrl = liveLinkUrl(url);
  const liveMessage = message && liveUrl !== url ? message.split(url).join(liveUrl) : message;
  const svg = useMemo(() => inviteQrSvg(liveUrl), [liveUrl]);

  useEffect(() => {
    frame.current?.scrollIntoView({ block: "center" });
  }, [liveUrl]);

  useEffect(() => {
    setPhone(initialPhone);
  }, [initialPhone]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(liveUrl);
      setCopied(true);
      setError(null);
    } catch {
      setCopied(false);
      setError("Select the link and copy it.");
    }
  }

  async function share() {
    const body = inviteShareBody(liveUrl, liveMessage);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `${brand.name} invite`, text: body, url: liveUrl });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    window.location.href = inviteSmsHref(liveUrl, liveMessage, phone);
  }

  const addressed = cleanSmsPhone(phone);

  return (
    <div className="invite-qr" data-testid="invite-qr" ref={frame}>
      <InviteBrand />
      <p className="invite-qr-label">Show in person — have them scan with their camera</p>
      <div className="invite-qr-frame" data-testid="invite-qr-frame" dangerouslySetInnerHTML={{ __html: svg }} />
      <label className="field">
        <span>Cell phone number</span>
        <input type="tel" inputMode="tel" autoComplete="tel" placeholder="(352) 555-0199" value={phone} onChange={(event) => setPhone(event.target.value)} />
      </label>
      {addressed ? (
        <>
          <a className="btn btn-primary btn-block" data-testid="text-invite" href={inviteSmsHref(liveUrl, liveMessage, phone)}>Text invite to {phone.trim()}</a>
          <button className="btn btn-ghost btn-block" type="button" data-testid="share-invite" onClick={share}>Share link</button>
        </>
      ) : (
        <button className="btn btn-primary btn-block" type="button" data-testid="share-invite" onClick={share}>Share / Text link</button>
      )}
      <button className="btn btn-ghost btn-block" type="button" data-testid="copy-invite" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
      <p className="invite-url" data-testid={urlTestId ?? "invite-url"}>{liveUrl}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

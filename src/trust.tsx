export function safeHttps(url?: string | null) {
  return url && url.startsWith("https://") ? url : null;
}

export function SocialLinks({ facebookUrl, instagramUrl }: { facebookUrl?: string | null; instagramUrl?: string | null }) {
  const facebook = safeHttps(facebookUrl);
  const instagram = safeHttps(instagramUrl);
  if (!facebook && !instagram) return null;
  return (
    <span className="row" data-testid="social-links">
      {facebook && <a href={facebook} target="_blank" rel="noopener noreferrer">Facebook</a>}
      {instagram && <a href={instagram} target="_blank" rel="noopener noreferrer">Instagram</a>}
    </span>
  );
}

export function TrustLine(props: {
  licensed?: boolean;
  insured?: boolean;
  licenseVerified?: boolean;
  insuredThrough?: string | null;
  licenseNumber?: string | null;
  licenseState?: string | null;
  insuranceCarrier?: string | null;
  priceRangeLabel?: string | null;
  freeEstimates?: boolean;
  typicalReply?: string | null;
}) {
  const badge = props.licensed && props.insured ? "Licensed & Insured" : props.licensed ? "Licensed" : props.insured ? "Insured" : null;
  if (!badge && !props.licenseVerified && !props.insuredThrough && !props.priceRangeLabel && !props.freeEstimates && !props.typicalReply && !props.licenseNumber) return null;
  return (
    <span className="trust-line" data-testid="trust-line">
      <span className="checks">
        {props.licenseVerified && <span className="pill pill-trust" data-testid="license-verified-badge">License Verified</span>}
        {props.insuredThrough && <span className="pill pill-trust" data-testid="insured-through-badge">{props.insuredThrough}</span>}
        {badge && <span className="pill pill-trust">{badge}</span>}
        {props.freeEstimates && <span className="pill pill-neutral">Free estimates</span>}
      </span>
      {props.licenseNumber && (
        <span className="small" style={{ display: "block" }}>{props.licenseState ? `${props.licenseState} ` : ""}{props.licenseNumber}{props.insuranceCarrier ? ` · ${props.insuranceCarrier}` : ""}</span>
      )}
      {!props.licenseNumber && props.insuranceCarrier && <span className="small muted" style={{ display: "block" }}>{props.insuranceCarrier}</span>}
      {props.priceRangeLabel && <span className="small" style={{ display: "block" }}>{props.priceRangeLabel}</span>}
      {props.typicalReply && <span className="small muted" style={{ display: "block" }}>{props.typicalReply}</span>}
    </span>
  );
}

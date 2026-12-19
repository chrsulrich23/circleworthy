export function RoleBadge({ role }: { role?: string | null }) {
  const pro = role === "sitter";
  const admin = role === "admin";
  const label = admin ? "Admin" : pro ? "Pro" : "Member";
  return (
    <span className={pro ? "role-badge role-badge-pro" : admin ? "role-badge role-badge-admin" : "role-badge role-badge-member"} data-testid="role-badge">
      {label}
    </span>
  );
}

import { useEffect } from "react";
import { NavLink, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { brand } from "../shared/brand";
import { useAuth } from "./auth";
import { Consent } from "./pages/consent";
import { GoogleDone, InviteAccept, Magic, Signup, Welcome } from "./pages/public";
import { Home } from "./pages/home";
import { Board, ClubHome, CreateClub, InviteManage, Schedule } from "./pages/club";
import { HoursPage, ProfilePage, SearchPage, SitterPage } from "./pages/people";
import { JobSheet, JobsPage } from "./pages/jobs";
import { AdminPage } from "./pages/admin";
import { CookieNotice, EarningsPage, ForgotPage, InboxPage, LegalPage, ResetPage, ThreadPage } from "./pages/more";
import { SharePage, StartPage } from "./pages/public";
import { BookPage } from "./pages/book";
import { HelpPage, Walkthrough } from "./pages/tour";
import { ServiceAreaPage } from "./pages/area";
import { ResetDemoButton } from "./pro-demo";
import { BrandLockup, NavIcon, Splash, type NavIconName } from "./ui";
import { NotificationBell } from "./notify";
import { RoleBadge } from "./role-badge";
import { NotificationsPage } from "./pages/notifications";
import { HistoryPage } from "./pages/history";
import { PostPage } from "./pages/post";
import { RepairQuotesPage } from "./repair-quotes";
import { InspectBidRespondPage } from "./pages/inspectbid";

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function FirstRun() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user || user.onboardingSeen || pathname === "/help" || pathname === "/clubs/new") return null;
  return (
    <div className="tour-overlay">
      <Walkthrough />
    </div>
  );
}

function MemberOnlySearch() {
  const { user } = useAuth();
  if (user?.role === "sitter") return <Navigate to="/home" replace />;
  return <SearchPage />;
}

function Protected() {
  const { user, booting, config } = useAuth();
  if (booting) return <Splash />;
  if (!user) return <Navigate to="/" replace />;
  const items: [string, string, NavIconName][] =
    user.role === "admin"
      ? [
          ["/admin", "Overview", "admin"],
          ["/profile", "You", "profile"],
        ]
      : user.role === "sitter"
        ? [
            ["/home", "Home", "home"],
            ["/bookings", "Jobs", "jobs"],
            ["/inbox", "Inbox", "inbox"],
            ["/availability", "Hours", "hours"],
            ["/profile", "You", "profile"],
          ]
        : [
            ["/home", "Home", "home"],
            ["/search", "Search", "search"],
            ["/bookings", "Bookings", "jobs"],
            ["/inbox", "Inbox", "inbox"],
            ["/profile", "You", "profile"],
          ];
  return (
    <div className="shell">
      <nav className="tabbar" aria-label="Primary">
        <div className="brand-side">
          <BrandLockup size={36} tagline />
          <div className="header-tools">
            <RoleBadge role={user.role} />
            <NotificationBell />
          </div>
        </div>
        {items.map(([to, label, icon]) => (
          <NavLink key={to} to={to} className={({ isActive }) => (isActive ? "active" : undefined)}>
            <NavIcon name={icon} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="main-col">
        <header className="app-brand">
          <BrandLockup size={28} />
          <div className="header-tools">
            <RoleBadge role={user.role} />
            <NotificationBell />
          </div>
        </header>
        <main className="content">
          {config?.demoMode && (
            <div className="demo-banner" data-testid="demo-banner">
              <span>Demo mode</span>
              {config.demoResetOpen ? <ResetDemoButton /> : <span className="muted">Reset from the staging workflow</span>}
            </div>
          )}
          {user.accountStatus === "pending_parent_consent" && user.consentUrl && (
            <div className="banner" data-testid="consent-banner">
              <p>A parent or guardian still needs to approve your account. Share this link:</p>
              <p><a href={user.consentUrl}>{user.consentUrl}</a></p>
              <button type="button" className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(user.consentUrl || "")}>Copy link</button>
            </div>
          )}
          <Outlet />
        </main>
        <FirstRun />
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="auth-wrap">
      <div className="auth-card stack">
        <BrandLockup size={36} />
        <h1>That page isn't here</h1>
        <a className="btn btn-primary" href="/">
          Back to {brand.name}
        </a>
      </div>
    </div>
  );
}

export function App() {
  return (
    <>
      <ScrollTop />
      <CookieNotice />
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/magic" element={<Magic />} />
        <Route path="/auth/google" element={<GoogleDone />} />
        <Route path="/invite/:token" element={<InviteAccept />} />
        <Route path="/consent/:token" element={<Consent />} />
        <Route path="/forgot" element={<ForgotPage />} />
        <Route path="/reset" element={<ResetPage />} />
        <Route path="/legal/:slug" element={<LegalPage />} />
        <Route path="/share/:token" element={<SharePage />} />
        <Route path="/inspectbid/respond/:token" element={<InspectBidRespondPage />} />
        <Route element={<Protected />}>
          <Route path="/home" element={<Home />} />
          <Route path="/book" element={<BookPage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/start" element={<StartPage />} />
          <Route path="/clubs/new" element={<CreateClub />} />
          <Route path="/clubs/:id" element={<ClubHome />} />
          <Route path="/clubs/:id/posts/:postId" element={<PostPage />} />
          <Route path="/clubs/:id/board" element={<Board />} />
          <Route path="/clubs/:id/schedule" element={<Schedule />} />
          <Route path="/clubs/:id/invite" element={<InviteManage />} />
          <Route path="/search" element={<MemberOnlySearch />} />
          <Route path="/sitters/:id" element={<SitterPage />} />
          <Route path="/bookings" element={<JobsPage />} />
          <Route path="/bookings/:id" element={<JobSheet />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/service-area" element={<ServiceAreaPage />} />
          <Route path="/availability" element={<HoursPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="/inbox/:id" element={<ThreadPage />} />
          <Route path="/earnings" element={<EarningsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/repair-quotes" element={<RepairQuotesPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

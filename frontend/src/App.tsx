import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";

import { Layout } from "./components/Layout";
import { Empty, Loading } from "./components/ui";
import { AdminDoor } from "./components/Waking";
import { useAuth } from "./lib/auth";
import { ForgotPasswordPage, LoginPage, RegisterPage } from "./pages/Auth";
import { BillsPage } from "./pages/Bills";
import { ChatPage } from "./pages/Chat";
import { ListingEditorPage, MyListingsPage } from "./pages/landlord/Listings";
import { PropertiesPage } from "./pages/landlord/Properties";
import { ListingDetailPage } from "./pages/ListingDetail";
import { NotificationsPage } from "./pages/Notifications";
import { ProfileEditPage, ProfilePage } from "./pages/Profile";
import { RequestsPage } from "./pages/Requests";
import { SavedPage, SearchPage } from "./pages/Search";
import { TenanciesPage } from "./pages/Tenancies";
import { TenancyDetailPage } from "./pages/TenancyDetail";

/** Pages for logged-in users. Searching and reading posts are public. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return children;
}

function LandlordOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  if (!user?.is_landlord)
    return (
      <Empty title={t("roles.landlord_only")}>
        <Link to="/profile" className="text-door hover:underline">{t("roles.enable_landlord")}</Link>
      </Empty>
    );
  return children;
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <Empty title={t("common.not_found")}>
      <Link to="/" className="text-door hover:underline">{t("nav.search")}</Link>
    </Empty>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="admin/*" element={<AdminDoor />} />
      <Route element={<Layout />}>
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        {/* Landing page: anyone can search and read posts without logging in. */}
        <Route index element={<SearchPage />} />
        <Route path="listings/:id" element={<ListingDetailPage />} />
        <Route
          element={
            <RequireAuth>
              <Outlet />
            </RequireAuth>
          }
        >
          <Route path="saved" element={<SavedPage />} />
          <Route path="requests" element={<RequestsPage />} />
          <Route path="chat" element={<ChatPage />} />
          <Route path="chat/:id" element={<ChatPage />} />
          <Route path="tenancies" element={<TenanciesPage />} />
          <Route path="tenancies/:id" element={<TenancyDetailPage />} />
          <Route path="bills" element={<BillsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="profile/edit" element={<ProfileEditPage />} />
          <Route path="landlord/properties" element={<LandlordOnly><PropertiesPage /></LandlordOnly>} />
          <Route path="landlord/listings" element={<LandlordOnly><MyListingsPage /></LandlordOnly>} />
          <Route path="landlord/listings/new" element={<LandlordOnly><ListingEditorPage /></LandlordOnly>} />
          <Route path="landlord/listings/:id/edit" element={<LandlordOnly><ListingEditorPage /></LandlordOnly>} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

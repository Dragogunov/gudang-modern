import '@vly-ai/integrations';
import { Toaster } from "@/components/ui/sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { VlyToolbar } from "../vly-toolbar-readonly.tsx";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import React, { StrictMode, useEffect, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation } from "react-router";
import "./index.css";

// Lazy load route components for better code splitting
const Landing = lazy(() => import("./pages/Landing.tsx"));
const AuthPage = lazy(() => import("./pages/Auth.tsx"));
const AppShell = lazy(() => import("./components/AppShell.tsx"));
const Home = lazy(() => import("./pages/dashboard/Home.tsx"));
const ScanPage = lazy(() => import("./pages/dashboard/Scan.tsx"));
const StokPage = lazy(() => import("./pages/dashboard/Stok.tsx"));
const DetailPage = lazy(() => import("./pages/dashboard/Detail.tsx"));
const RiwayatPage = lazy(() => import("./pages/dashboard/Riwayat.tsx"));
const LaporanPage = lazy(() => import("./pages/dashboard/Laporan.tsx"));
const AnalitikPage = lazy(() => import("./pages/dashboard/Analitik.tsx"));
const AdminPage = lazy(() => import("./pages/dashboard/Admin.tsx"));
const OpnamePage = lazy(() => import("./pages/dashboard/Opname.tsx"));
const StockListPage = lazy(() => import("./pages/dashboard/StockList.tsx"));
const ReturPage = lazy(() => import("./pages/dashboard/Retur.tsx"));
const DefectPage = lazy(() => import("./pages/dashboard/Defect.tsx"));
// Fungsi RequireAuth dipakai bersama; shell R&D sudah punya guard izin sendiri.
const RndShell = lazy(() => import("./features/rnd/RndShell.tsx"));
const RndRingkasan = lazy(() => import("./features/rnd/Ringkasan.tsx"));
const RndPipeline = lazy(() => import("./features/rnd/Pipeline.tsx"));
const RndPo = lazy(() => import("./features/rnd/Po.tsx"));
const RndProyek = lazy(() => import("./features/rnd/Proyek.tsx"));
const RndPerforma = lazy(() => import("./features/rnd/Performa.tsx"));
const RndErp = lazy(() => import("./features/rnd/Erp.tsx"));
const RndPengaturan = lazy(() => import("./features/rnd/Pengaturan.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

// Simple loading fallback for route transitions
function RouteLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-pulse text-muted-foreground">Loading...</div>
    </div>
  );
}

/** Silent error boundary — if VlyToolbar crashes it renders nothing instead of
 *  crashing the whole app (e.g. hook errors in the browser runtime). */
class ToolbarErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err: Error) {
    console.warn("[VlyToolbar] Caught error, toolbar disabled:", err.message);
  }
  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

/** Hard guard so runtime errors never leave the preview as a blank page. */
class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string; stack: string }
> {
  state = { hasError: false, message: "", stack: "" };
  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error.message || "Unknown runtime error",
      stack: error.stack || "",
    };
  }
  componentDidCatch(err: Error) {
    console.error("[Preview] Root crash:", err);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-6">
          <div className="max-w-lg text-center">
            <p className="text-sm font-semibold">Preview runtime error</p>
            <p className="mt-2 text-xs text-muted-foreground break-words">
              {this.state.message}
            </p>
            {this.state.stack && (
              <pre className="mt-3 text-left text-[10px] leading-4 text-muted-foreground/80 max-h-40 overflow-auto rounded border border-border/60 p-2">
                {this.state.stack}
              </pre>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);



function RouteSyncer() {
  const location = useLocation();
  useEffect(() => {
    window.parent.postMessage(
      { type: "iframe-route-change", path: location.pathname },
      "*",
    );
  }, [location.pathname]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.data?.type === "navigate") {
        if (event.data.direction === "back") window.history.back();
        if (event.data.direction === "forward") window.history.forward();
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  return null;
}


createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RootErrorBoundary>
      <ToolbarErrorBoundary>
        <VlyToolbar />
      </ToolbarErrorBoundary>
      <ConvexAuthProvider client={convex}>
        <BrowserRouter>
          <RouteSyncer />
          <Suspense fallback={<RouteLoading />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route
                path="/auth"
                element={<AuthPage redirectAfterAuth="/dashboard" />}
              />
              <Route
                path="/dashboard"
                element={
                  <RequireAuth>
                    <AppShell />
                  </RequireAuth>
                }
              >
                <Route index element={<Home />} />
                <Route path="scan" element={<ScanPage />} />
                <Route path="stok" element={<StokPage />} />
                <Route path="stok/:productId" element={<DetailPage />} />
                <Route path="riwayat" element={<RiwayatPage />} />
                <Route path="opname" element={<OpnamePage />} />
                <Route path="stocklist" element={<StockListPage />} />
                <Route path="retur" element={<ReturPage />} />
                <Route path="defect" element={<DefectPage />} />
                <Route path="laporan" element={<LaporanPage />} />
                <Route path="analitik" element={<AnalitikPage />} />
                <Route path="admin" element={<AdminPage />} />
              </Route>

              {/* Dashboard R&D — shell sendiri di /rnd (di LUAR AppShell gudang).
                  Tombol aksesnya di halaman utama (Landing), bukan di navigasi
                  dashboard gudang. Rute spesifik /rnd menang atas splat "*". */}
              <Route
                path="/rnd"
                element={
                  <RequireAuth>
                    <RndShell />
                  </RequireAuth>
                }
              >
                <Route index element={<RndRingkasan />} />
                <Route path="pipeline" element={<RndPipeline />} />
                <Route path="po" element={<RndPo />} />
                <Route path="proyek/:proyekId" element={<RndProyek />} />
                <Route path="performa" element={<RndPerforma />} />
                <Route path="erp" element={<RndErp />} />
                <Route path="pengaturan" element={<RndPengaturan />} />
              </Route>

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster />
      </ConvexAuthProvider>
    </RootErrorBoundary>
  </StrictMode>,
);

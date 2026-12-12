import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/hooks/useAuth";

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  signOut: vi.fn(),
  unsubscribe: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {
  getSession: auth.getSession,
  signOut: auth.signOut,
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe: auth.unsubscribe } } }),
} } }));

function SessionState() {
  const { loading, user } = useAuth();
  return <output>{loading ? "pending" : user ? "signed-in" : "signed-out"}</output>;
}

describe("Session loading recovery", () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear(); });
  it("finishes checking when the session request rejects", async () => {
    auth.getSession.mockRejectedValue(new Error("Network disconnected"));
    render(<AuthProvider><SessionState /></AuthProvider>);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("signed-out"));
  });
  it("keeps loading until the actual session request completes", async () => {
    let resolveSession: ((value: { data: { session: null } }) => void) | undefined;
    auth.getSession.mockImplementation(() => new Promise(resolve => { resolveSession = resolve; }));
    render(<AuthProvider><SessionState /></AuthProvider>);
    expect(screen.getByRole("status").textContent).toBe("pending");
    await act(async () => { resolveSession?.({ data: { session: null } }); });
    expect(screen.getByRole("status").textContent).toBe("signed-out");
  });
  it("ends a non-remembered session in a new tab", async () => {
    localStorage.setItem("nirmaan-remember", "0");
    auth.signOut.mockResolvedValue({ error: null });
    auth.getSession.mockResolvedValue({ data: { session: null } });
    render(<AuthProvider><SessionState /></AuthProvider>);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("signed-out"));
    expect(auth.signOut).toHaveBeenCalledOnce();
  });
  it("keeps a non-remembered session alive in the current tab", async () => {
    localStorage.setItem("nirmaan-remember", "0");
    sessionStorage.setItem("nirmaan-alive", "1");
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "test" } } } });
    render(<AuthProvider><SessionState /></AuthProvider>);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("signed-in"));
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GoogleSignIn } from "@/components/nirmaan/AuthCard";
import { ProfileDialog } from "@/components/nirmaan/ProfileDialog";
import { ALIVE_KEY, REMEMBER_KEY } from "@/hooks/useAuth";

const mocks = vi.hoisted(() => ({ oauth: vi.fn(), save: vi.fn() }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: mocks.oauth } } }));
vi.mock("@/components/nirmaan/Logo", () => ({ Logo: () => null }));
vi.mock("@/lib/profile", async importOriginal => ({ ...(await importOriginal<typeof import("@/lib/profile")>()), saveProfile: mocks.save }));

describe("account controls", () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear(); mocks.oauth.mockResolvedValue({}); });
  it("respects Remember me off when starting Google sign-in", async () => {
    render(<GoogleSignIn remember={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(mocks.oauth).toHaveBeenCalled());
    expect(localStorage.getItem(REMEMBER_KEY)).toBe("0");
    expect(sessionStorage.getItem(ALIVE_KEY)).toBe("1");
  });
  it("lets a new user dismiss the optional profile without a save", () => {
    const close = vi.fn();
    render(<QueryClientProvider client={new QueryClient()}><ProfileDialog userId="test" profile={null} open onOpenChange={close} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(close).toHaveBeenCalledWith(false);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
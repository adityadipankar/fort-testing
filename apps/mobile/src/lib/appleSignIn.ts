import { Platform } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";

/** Sign in with Apple exists only on iOS (13+), and only where the device supports it. */
export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

export type AppleResult = { identityToken: string; nonce: string; name?: string } | { error: string } | null;

/**
 * Ask Apple to sign in. A fresh random nonce is hashed into the request, so
 * the server can tell the token was made for this sign-in. Apple shares the
 * name (and email) only the first time; the server keeps them. Null when the
 * person cancels.
 */
export async function startAppleSignIn(): Promise<AppleResult> {
  const nonce = Crypto.randomUUID() + Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  try {
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
    if (!cred.identityToken) return { error: "Apple didn't return a sign-in. Try again." };
    const name = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(" ") || undefined;
    return { identityToken: cred.identityToken, nonce, name };
  } catch (e) {
    if ((e as { code?: string }).code === "ERR_REQUEST_CANCELED") return null;
    return { error: "Couldn't sign in with Apple. Try again." };
  }
}

// THIS FILE IS READ ONLY. Do not touch this file unless you are correctly adding a new auth provider in accordance to the vly auth documentation

import { convexAuth } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";
import { emailOtp } from "./auth/emailOtp";


export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  // Provider "Anonymous" (masuk sebagai tamu) dihapus — semua akun wajib
  // email & kata sandi. Akun baru otomatis berperan sebagai pegawai (staff).
  providers: [Password, emailOtp],
});

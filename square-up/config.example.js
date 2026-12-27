// Leave the first two empty to run without accounts. To go online, paste the two
// values from your Supabase project (see SETUP.md). The publishable key is meant
// to be public. Never put a secret or service_role key here.
window.CONFIG = {
  supabaseUrl: '',   // https://abcdefgh.supabase.co
  supabaseKey: '',   // sb_publishable_...
  google: false,     // true once Google sign-in is switched on in Supabase
  email: false,      // true once your own email sender is set up (adds "Forgot password?")
};

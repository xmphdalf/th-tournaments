// Settings the integration tests run with, unless the environment sets them: a sign-in domain
// (the tests check that other addresses are refused) and the default time zone.
// Import it first in every *.integration.ts file.
process.env.ALLOWED_EMAIL_DOMAIN ??= "example.com";
process.env.APP_TIME_ZONE ??= "Asia/Kolkata";

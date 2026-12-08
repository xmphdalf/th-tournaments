/* global SwaggerUIBundle */
const login = document.getElementById("login");
const logout = document.getElementById("logout");
const statusLine = document.getElementById("status");

async function showSession() {
  const response = await fetch("/api/me");
  const me = response.ok ? await response.json() : null;
  login.hidden = Boolean(me);
  logout.hidden = !me;
  statusLine.textContent = me ? "Signed in as " + me.email : "Sign in to test protected endpoints.";
}
login.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const response = await fetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(login))),
    });
    login.elements.password.value = "";
    if (!response.ok)
      throw new Error(
        response.status === 429
          ? "Too many attempts. Try again later."
          : "Sign-in failed. Check your credentials.",
      );
    await showSession();
  } catch (error) {
    statusLine.textContent = error.message;
  }
});
logout.addEventListener("click", async () => {
  try {
    const response = await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!response.ok) throw new Error("Sign-out failed.");
    window.location.reload();
  } catch (error) {
    statusLine.textContent = error.message;
  }
});
showSession().catch(() => {
  statusLine.textContent = "Session unavailable.";
});
SwaggerUIBundle({
  url: "/api/openapi",
  dom_id: "#swagger-ui",
  validatorUrl: null,
  queryConfigEnabled: false,
  withCredentials: true,
  deepLinking: true,
  persistAuthorization: false,
  defaultModelsExpandDepth: -1,
});

const API_URL = "/api/services";

const serviceList = document.getElementById("service-list");
const loading = document.getElementById("loading");
const emptyState = document.getElementById("empty-state");
const message = document.getElementById("message");
const form = document.getElementById("service-form");
const refreshBtn = document.getElementById("refresh-btn");
const lastUpdated = document.getElementById("last-updated");
const adminTokenField = document.getElementById("admin-token");
const adminLoginBtn = document.getElementById("admin-login-btn");
const adminLogoutBtn = document.getElementById("admin-logout-btn");
const adminStatus = document.getElementById("admin-status");

const totalCount = document.getElementById("total-count");
const healthyCount = document.getElementById("healthy-count");
const degradedCount = document.getElementById("degraded-count");
const downCount = document.getElementById("down-count");

function showMessage(text, type = "success") {
  message.textContent = text;
  message.className = `message show ${type}`;
  setTimeout(() => { message.className = "message"; }, 3000);
}

function escapeHTML(value) {
  const div = document.createElement("div");
  div.textContent = String(value ?? "");
  return div.innerHTML;
}

function safeHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

function getAdminToken() { return sessionStorage.getItem("ssd_admin_token"); }
function authHeaders() {
  const token = getAdminToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
function refreshAdminStatus() {
  adminStatus.textContent = getAdminToken() ? "Admin token stored for this tab" : "Read-only mode";
  adminLoginBtn.hidden = Boolean(getAdminToken());
  adminLogoutBtn.hidden = !getAdminToken();
  adminTokenField.hidden = Boolean(getAdminToken());
}

adminLoginBtn.addEventListener("click", () => {
  const token = adminTokenField.value.trim();
  if (!token) return showMessage("Enter the admin token.", "error");
  sessionStorage.setItem("ssd_admin_token", token);
  adminTokenField.value = "";
  refreshAdminStatus();
  showMessage("Admin token saved for this browser tab. It will be checked on your next write.");
});
adminLogoutBtn.addEventListener("click", () => {
  sessionStorage.removeItem("ssd_admin_token");
  refreshAdminStatus();
  showMessage("Admin token cleared.");
});

function updateSummary(services) {
  totalCount.textContent = services.length;
  healthyCount.textContent = services.filter(s => s.status === "healthy").length;
  degradedCount.textContent = services.filter(s => s.status === "degraded").length;
  downCount.textContent = services.filter(s => s.status === "down").length;
}

function renderServices(services) {
  serviceList.innerHTML = "";
  updateSummary(services);
  if (!services.length) {
    emptyState.style.display = "block";
    return;
  }
  emptyState.style.display = "none";
  services.forEach(service => {
    const article = document.createElement("article");
    article.className = "service-card";
    const httpUrl = safeHttpUrl(service.url);
    article.innerHTML = `
      <div class="service-info">
        <h3>${escapeHTML(service.name)}</h3>
        <p>Environment: ${escapeHTML(service.environment)}</p>
        ${httpUrl ? `<a href="${escapeHTML(httpUrl)}" target="_blank" rel="noopener noreferrer">${escapeHTML(service.url)}</a>` : `<span>Invalid service URL</span>`}
      </div>
      <span class="status ${["healthy", "degraded", "down"].includes(service.status) ? service.status : "unknown"}">${escapeHTML(service.status)}</span>
      <div class="service-actions">
        <button class="delete-btn" data-id="${escapeHTML(service._id)}">Delete</button>
      </div>
    `;
    serviceList.appendChild(article);
  });
}

async function loadServices() {
  loading.style.display = "block";
  emptyState.style.display = "none";
  try {
    const response = await fetch(API_URL);
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Failed to load services");
    renderServices(result.data);
    lastUpdated.textContent = `Updated ${new Date().toLocaleTimeString()}`;
  } catch (error) {
    showMessage("Could not connect to the backend.", "error");
  } finally {
    loading.style.display = "none";
  }
}

async function createService(service) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(service)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "Failed to create service");
  return result;
}

async function deleteService(id) {
  if (!confirm("Delete this service from the inventory?")) return;
  try {
    const response = await fetch(`${API_URL}/${id}`, { method: "DELETE", headers: authHeaders() });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Failed to delete service");
    showMessage("Service deleted successfully.");
    await loadServices();
  } catch (error) {
    showMessage(error.message, "error");
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const service = {
    name: document.getElementById("name").value.trim(),
    environment: document.getElementById("environment").value.trim(),
    url: document.getElementById("url").value.trim(),
    status: document.getElementById("status").value
  };
  try {
    await createService(service);
    form.reset();
    showMessage("Service registered successfully.");
    await loadServices();
  } catch (error) {
    showMessage(error.message, "error");
  }
});

serviceList.addEventListener("click", event => {
  if (event.target.classList.contains("delete-btn")) deleteService(event.target.dataset.id);
});
refreshBtn.addEventListener("click", loadServices);
refreshAdminStatus();
loadServices();

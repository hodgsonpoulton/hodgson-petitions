// 1. Replace this object with the Firebase web app config from Firebase Console.
const firebaseConfig = {
  apiKey: "AIzaSyBg1B6uw-3F1ylziUpVR9lF5cC8Eg0z7l0",
  authDomain: "hodgson-petitions.firebaseapp.com",
  projectId: "hodgson-petitions",
  storageBucket: "hodgson-petitions.firebasestorage.app",
  messagingSenderId: "561500943153",
  appId: "1:561500943153:web:7ca56fdafdb37640207610",
  measurementId: "G-NYZ03NL5K7"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

const list = document.getElementById("petition-list");
const countLabel = document.getElementById("petition-count");
const createModal = document.getElementById("create-modal");
const signModal = document.getElementById("sign-modal");
const searchInput = document.getElementById("search");
let currentUser = null;
let petitions = [];
let signingPetitionId = null;
let toastTimer;

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}
function openModal(modal) { modal.classList.remove("hidden"); }
function closeModal(modal) { modal.classList.add("hidden"); }
function clean(value) { return String(value || "").trim().replace(/\s+/g, " "); }
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function formatDate(timestamp) {
  if (!timestamp) return "Recently";
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function setBusy(form, busy, label) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = busy;
  if (busy) { button.dataset.original = button.textContent; button.textContent = label; }
  else { button.textContent = button.dataset.original || label; }
}

document.getElementById("open-create").addEventListener("click", () => openModal(createModal));
document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => closeModal(document.getElementById(button.dataset.close)));
});
[createModal, signModal].forEach(modal => modal.addEventListener("click", e => {
  if (e.target === modal) closeModal(modal);
}));
document.addEventListener("keydown", e => {
  if (e.key === "Escape") { closeModal(createModal); closeModal(signModal); }
});

auth.signInAnonymously().catch(error => {
  console.error(error);
  list.innerHTML = '<div class="empty-state">Could not connect. Check the Firebase setup and try refreshing.</div>';
});

auth.onAuthStateChanged(user => {
  currentUser = user;
  if (user) listenForPetitions();
});

function listenForPetitions() {
  db.collection("petitions").orderBy("createdAt", "desc").onSnapshot(snapshot => {
    petitions = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderPetitions();
  }, error => {
    console.error(error);
    list.innerHTML = '<div class="empty-state">Could not load petitions. Check your Firestore rules.</div>';
    countLabel.textContent = "Unable to load";
  });
}

function renderPetitions() {
  const query = clean(searchInput.value).toLowerCase();
  const filtered = petitions.filter(p => `${p.title || ""} ${p.description || ""}`.toLowerCase().includes(query));
  countLabel.textContent = `${filtered.length} petition${filtered.length === 1 ? "" : "s"}`;
  if (!filtered.length) {
    list.innerHTML = `<div class="empty-state">${query ? "No petitions match your search." : "No petitions yet. Be the first to create one."}</div>`;
    return;
  }
  list.innerHTML = filtered.map(p => `
    <article class="petition-card">
      <div class="card-top">
        <span class="card-author">Started by ${escapeHtml(p.creatorName || "A student")} · ${formatDate(p.createdAt)}</span>
        <span class="signature-count">${Number(p.signatureCount || 0)} signature${Number(p.signatureCount || 0) === 1 ? "" : "s"}</span>
      </div>
      <h2>${escapeHtml(p.title || "Untitled petition")}</h2>
      <p>${escapeHtml(p.description || "")}</p>
      <div class="card-bottom">
        <span class="card-school">Form ${escapeHtml(p.creatorForm || "—")} · Set ${escapeHtml(p.creatorSet || "—")}</span>
        <button class="button button-dark button-small" data-sign="${p.id}">Sign petition</button>
      </div>
    </article>`).join("");
  list.querySelectorAll("[data-sign]").forEach(button => button.addEventListener("click", () => {
    signingPetitionId = button.dataset.sign;
    const petition = petitions.find(p => p.id === signingPetitionId);
    if (!petition) return;
    document.getElementById("sign-petition-title").textContent = petition.title;
    document.getElementById("sign-error").textContent = "";
    document.getElementById("sign-form").reset();
    openModal(signModal);
  }));
}
searchInput.addEventListener("input", renderPetitions);

document.getElementById("create-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const firstName = clean(data.get("firstName"));
  const lastName = clean(data.get("lastName"));
  const schoolForm = clean(data.get("form"));
  const set = clean(data.get("set"));
  const title = clean(data.get("title"));
  const description = clean(data.get("description"));
  const errorEl = document.getElementById("create-error");
  errorEl.textContent = "";
  if (!firstName || !lastName || !schoolForm || !set || !title || !description) {
    errorEl.textContent = "Please complete every field."; return;
  }
  if (!currentUser) { errorEl.textContent = "Still connecting to Firebase. Try again in a moment."; return; }
  setBusy(form, true, "Publishing...");
  try {
    await db.collection("petitions").add({
      creatorUid: currentUser.uid,
      creatorName: `${firstName} ${lastName}`,
      creatorForm: schoolForm,
      creatorSet: set,
      title, description,
      signatureCount: 0,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    form.reset();
    closeModal(createModal);
    showToast("Your petition has been published.");
  } catch (error) {
    console.error(error);
    errorEl.textContent = "Could not publish. Check your Firebase setup and Firestore rules.";
  } finally { setBusy(form, false, "Publish petition"); }
});

document.getElementById("sign-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const firstName = clean(data.get("firstName"));
  const lastName = clean(data.get("lastName"));
  const schoolForm = clean(data.get("form"));
  const set = clean(data.get("set"));
  const errorEl = document.getElementById("sign-error");
  errorEl.textContent = "";
  if (!firstName || !lastName || !schoolForm || !set) {
    errorEl.textContent = "Please complete every field."; return;
  }
  if (!currentUser || !signingPetitionId) { errorEl.textContent = "Still connecting. Please try again."; return; }
  setBusy(form, true, "Signing...");
  const petitionRef = db.collection("petitions").doc(signingPetitionId);
  const signatureRef = petitionRef.collection("signatures").doc(currentUser.uid);
  try {
    await db.runTransaction(async transaction => {
      const [petitionSnap, signatureSnap] = await Promise.all([
        transaction.get(petitionRef), transaction.get(signatureRef)
      ]);
      if (!petitionSnap.exists) throw new Error("This petition no longer exists.");
      if (signatureSnap.exists) throw new Error("You have already signed this petition from this browser.");
      transaction.set(signatureRef, {
        signerUid: currentUser.uid,
        fullName: `${firstName} ${lastName}`,
        form: schoolForm,
        set,
        signedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      transaction.update(petitionRef, {
        signatureCount: firebase.firestore.FieldValue.increment(1)
      });
    });
    form.reset();
    closeModal(signModal);
    showToast("Thanks — your signature has been added.");
  } catch (error) {
    console.error(error);
    errorEl.textContent = error.message.includes("already signed")
      ? error.message
      : error.message.includes("no longer exists") ? error.message
      : "Could not add your signature. Check your connection and Firestore rules.";
  } finally { setBusy(form, false, "Sign petition"); }
});

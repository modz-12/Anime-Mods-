// ==========================================================================
// Anime Mods - shared application logic (used by every page)
// ==========================================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged, updateProfile
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, getDoc, setDoc,
  onSnapshot, query, orderBy, serverTimestamp, arrayUnion, arrayRemove, increment
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
  getStorage, ref, uploadBytes, getDownloadURL, deleteObject
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyAujX9lSh8lE0SaxXt9_bYxSuDwBP9a3Gk",
  authDomain: "anime-mods-223.firebaseapp.com",
  projectId: "anime-mods-223",
  storageBucket: "anime-mods-223.firebasestorage.app",
  messagingSenderId: "226826078586",
  appId: "1:226826078586:web:6415e86c044be231e2aec3",
  measurementId: "G-6PFV9KVWVB"
};

const ADMIN_EMAIL = "ahkr6269@gmail.com";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

const State = {
  user: null,
  profile: null,
  isRegister: false,
  posts: [],
  searchQuery: '',
  editingPostId: null,
  pendingFile: null
};

const PAGE = document.body.dataset.page || 'home'; // home | latest | post | profile

// ---------------------------------------------------------------------
// Offline / connectivity handling  -> never show a blank white page
// ---------------------------------------------------------------------
function setOffline(isOffline) {
  const overlay = document.getElementById('offlineOverlay');
  if (!overlay) return;
  overlay.classList.toggle('show', isOffline);
}
window.addEventListener('online', () => { setOffline(false); location.reload(); });
window.addEventListener('offline', () => setOffline(true));
setOffline(!navigator.onLine);

// If the app never finishes booting (blocked CDN, no internet, etc.)
// show a friendly fallback instead of a blank page.
let appBooted = false;
setTimeout(() => {
  if (!appBooted && !document.getElementById('offlineOverlay')?.classList.contains('show')) {
    const fatal = document.getElementById('appFatalError');
    if (fatal) fatal.classList.add('show');
  }
}, 8000);

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------
function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function timeAgo(ts) {
  if (!ts) return '';
  const date = ts.toDate ? ts.toDate() : new Date(ts);
  const diff = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diff < 60) return 'الآن';
  if (diff < 3600) return `منذ ${Math.floor(diff/60)} د`;
  if (diff < 86400) return `منذ ${Math.floor(diff/3600)} س`;
  if (diff < 2592000) return `منذ ${Math.floor(diff/86400)} يوم`;
  return date.toLocaleDateString('ar-EG');
}
function trendingScore(post) {
  return (post.likesCount||0) * 2 + (post.commentsCount||0) * 3;
}
function isAdmin() {
  return !!(State.profile && State.profile.role === 'admin');
}
function mediaIcon(type) {
  if (type === 'image') return 'fa-image';
  if (type === 'video') return 'fa-film';
  return 'fa-file-lines';
}
function qs(id) { return document.getElementById(id); }

// ---------------------------------------------------------------------
// UI (modals shared across pages)
// ---------------------------------------------------------------------
window.UI = {
  showModal(id) { qs(id)?.classList.remove('hidden'); },
  closeModal(id) { qs(id)?.classList.add('hidden'); },
  toggleAuthMode() {
    State.isRegister = !State.isRegister;
    qs('nameField').style.display = State.isRegister ? 'block' : 'none';
    qs('authTitle').innerText = State.isRegister ? 'إنشاء حساب جديد' : 'تسجيل الدخول';
    qs('authSubmitBtn').innerText = State.isRegister ? 'تسجيل' : 'دخول';
    qs('authSwitchText').innerText = State.isRegister ? 'تسجيل الدخول' : 'إنشاء حساب جديد';
    qs('authError').innerText = '';
  }
};

function translateAuthError(code) {
  const map = {
    'auth/email-already-in-use': 'هذا البريد الإلكتروني مستخدم بالفعل',
    'auth/invalid-email': 'صيغة البريد الإلكتروني غير صحيحة',
    'auth/weak-password': 'كلمة المرور ضعيفة (6 أحرف على الأقل)',
    'auth/wrong-password': 'كلمة المرور غير صحيحة',
    'auth/user-not-found': 'لا يوجد حساب بهذا البريد',
    'auth/invalid-credential': 'بيانات الدخول غير صحيحة',
    'auth/popup-closed-by-user': 'تم إغلاق نافذة تسجيل الدخول',
    'auth/network-request-failed': 'تعذر الاتصال بالخادم، تحقق من اتصالك بالإنترنت'
  };
  return map[code];
}

window.App = {
  async handleAuth(e) {
    e.preventDefault();
    const errBox = qs('authError');
    errBox.innerText = '';
    const email = qs('authEmail').value.trim();
    const password = qs('authPassword').value;
    const name = qs('authName').value.trim();
    try {
      if (State.isRegister) {
        if (!name) { errBox.innerText = 'الرجاء إدخال الاسم'; return; }
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
        await setDoc(doc(db, "users", cred.user.uid), {
          name, email,
          role: email.toLowerCase() === ADMIN_EMAIL ? 'admin' : 'user',
          createdAt: serverTimestamp()
        });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      UI.closeModal('authModal');
      qs('authForm').reset();
    } catch (err) {
      errBox.innerText = translateAuthError(err.code) || err.message;
    }
  },

  async loginGoogle() {
    const errBox = qs('authError');
    try {
      const provider = new GoogleAuthProvider();
      const res = await signInWithPopup(auth, provider);
      const email = (res.user.email || '').toLowerCase();
      const userRef = doc(db, "users", res.user.uid);
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        await setDoc(userRef, {
          name: res.user.displayName || 'مستخدم',
          email,
          role: email === ADMIN_EMAIL ? 'admin' : 'user',
          createdAt: serverTimestamp()
        });
      }
      UI.closeModal('authModal');
    } catch (err) {
      errBox.innerText = translateAuthError(err.code) || err.message;
    }
  },

  async logout(e) {
    if (e) e.stopPropagation();
    await signOut(auth);
    window.location.href = 'index.html';
  },

  handleSearch(q) {
    State.searchQuery = q.trim();
    if (PAGE === 'home' || PAGE === 'latest') renderFeed();
  }
};

// ---------------------------------------------------------------------
// Auth state -> header / nav
// ---------------------------------------------------------------------
onAuthStateChanged(auth, async (user) => {
  appBooted = true;
  State.user = user;
  const authContainer = qs('authActions');
  const fab = qs('fab');
  const adminTag = qs('adminTag');

  if (user) {
    try {
      const snap = await getDoc(doc(db, "users", user.uid));
      State.profile = snap.exists() ? snap.data() : { name: user.displayName, email: user.email, role: 'user' };
    } catch (e) {
      State.profile = { name: user.displayName, email: user.email, role: 'user' };
    }
    const initial = (State.profile.name || 'U').charAt(0).toUpperCase();
    if (authContainer) authContainer.innerHTML = `
      <div class="user-pill" onclick="window.location.href='profile.html'">
        <div class="user-avatar">${initial}</div>
        <span style="font-size:.85rem;font-weight:700;">${escapeHtml(State.profile.name || 'قارئ')}</span>
        <button class="icon-btn" style="width:28px;height:28px;" onclick="App.logout(event)"><i class="fa-solid fa-right-from-bracket" style="font-size:.7rem;"></i></button>
      </div>`;
    if (fab) fab.classList.toggle('hidden', !isAdmin());
    if (adminTag) adminTag.classList.toggle('hidden', !isAdmin());
  } else {
    State.profile = null;
    if (authContainer) authContainer.innerHTML = `<button class="btn btn-primary" onclick="UI.showModal('authModal')">تسجيل الدخول</button>`;
    if (fab) fab.classList.add('hidden');
    if (adminTag) adminTag.classList.add('hidden');
  }

  if (PAGE === 'profile') renderProfilePage();
});

// ---------------------------------------------------------------------
// Posts feed (index.html = trending, latest.html = newest)
// ---------------------------------------------------------------------
function subscribePosts() {
  const q = query(collection(db, "posts"), orderBy("createdAt", "desc"));
  onSnapshot(q, (snap) => {
    appBooted = true;
    State.posts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderFeed();
  }, (err) => {
    console.error('posts subscription error', err);
    if (!navigator.onLine) setOffline(true);
  });
}

function getFilteredSortedPosts() {
  let list = [...State.posts];
  if (State.searchQuery) {
    const q = State.searchQuery.toLowerCase();
    list = list.filter(p => (p.title||'').toLowerCase().includes(q) || (p.content||'').toLowerCase().includes(q));
  }
  if (PAGE === 'latest') {
    list.sort((a,b) => (b.createdAt?.toMillis?.()||0) - (a.createdAt?.toMillis?.()||0));
  } else {
    list.sort((a,b) => trendingScore(b) - trendingScore(a));
  }
  return list;
}

function renderStoryCard(post) {
  const liked = State.user && (post.likedBy || []).includes(State.user.uid);
  let mediaHtml = `<div class="file-fallback"><i class="fa-solid ${mediaIcon(post.mediaType)}"></i></div>`;
  if (post.mediaUrl && post.mediaType === 'image') mediaHtml = `<img src="${post.mediaUrl}" alt="${escapeHtml(post.title)}" loading="lazy">`;
  else if (post.mediaUrl && post.mediaType === 'video') mediaHtml = `<video src="${post.mediaUrl}" muted></video>`;

  const adminActions = isAdmin() ? `
    <div class="story-admin-actions">
      <div class="mini-icon-btn" onclick="event.preventDefault();event.stopPropagation();PostForm.openEdit('${post.id}')"><i class="fa-solid fa-pen"></i></div>
      <div class="mini-icon-btn" onclick="event.preventDefault();event.stopPropagation();PostForm.remove('${post.id}')"><i class="fa-solid fa-trash"></i></div>
    </div>` : '';

  return `
    <a class="story-card" href="post.html?id=${post.id}">
      ${adminActions}
      <div class="story-media-wrapper">
        <span class="story-badge">${trendingScore(post) > 0 ? '🔥 رائج' : 'جديد'}</span>
        ${mediaHtml}
      </div>
      <div class="story-info">
        <div class="story-title">${escapeHtml(post.title || 'بدون عنوان')}</div>
        <div class="story-desc">${escapeHtml(post.content || '')}</div>
        <div class="story-meta">
          <span class="stat ${liked?'liked':''}"><i class="fa-solid fa-heart"></i> ${post.likesCount||0}</span>
          <span class="stat"><i class="fa-solid fa-comment"></i> ${post.commentsCount||0}</span>
        </div>
      </div>
    </a>`;
}

function renderFeed() {
  const mount = qs('feedGrid');
  if (!mount) return;
  const list = getFilteredSortedPosts();
  mount.innerHTML = list.length
    ? list.map(renderStoryCard).join('')
    : `<div class="empty-state"><i class="fa-solid fa-ghost"></i>لا توجد منشورات حتى الآن</div>`;
}

// ---------------------------------------------------------------------
// Post create / edit / delete (admin only)
// ---------------------------------------------------------------------
window.PostForm = {
  openCreate() {
    if (!isAdmin()) return;
    State.editingPostId = null;
    State.pendingFile = null;
    qs('postFormTitle').innerText = 'منشور جديد';
    qs('postSubmitBtn').innerText = 'نشر';
    qs('postTitleInput').value = '';
    qs('postContentInput').value = '';
    qs('postFilePreview').innerText = '';
    qs('postFormError').innerText = '';
    UI.showModal('postFormModal');
  },
  openEdit(postId) {
    if (!isAdmin()) return;
    const post = State.posts.find(p => p.id === postId) || State.currentPost;
    if (!post) return;
    State.editingPostId = postId;
    State.pendingFile = null;
    qs('postFormTitle').innerText = 'تعديل المنشور';
    qs('postSubmitBtn').innerText = 'حفظ التعديلات';
    qs('postTitleInput').value = post.title || '';
    qs('postContentInput').value = post.content || '';
    qs('postFilePreview').innerText = post.mediaUrl ? 'يوجد ملف مرفق حالياً (اختر ملفاً جديداً لاستبداله)' : '';
    qs('postFormError').innerText = '';
    UI.showModal('postFormModal');
  },
  onFileChange(e) {
    const file = e.target.files[0];
    State.pendingFile = file || null;
    qs('postFilePreview').innerText = file ? `تم اختيار: ${file.name}` : '';
  },
  async remove(postId) {
    if (!isAdmin()) return;
    if (!confirm('هل تريد حذف هذا المنشور نهائياً؟')) return;
    try {
      const post = State.posts.find(p => p.id === postId) || State.currentPost;
      await deleteDoc(doc(db, "posts", postId));
      if (post?.mediaPath) { try { await deleteObject(ref(storage, post.mediaPath)); } catch (e) {} }
      if (PAGE === 'post') window.location.href = 'index.html';
    } catch (err) {
      alert('تعذر حذف المنشور: ' + err.message);
    }
  },
  async submit(e) {
    e.preventDefault();
    if (!isAdmin()) return;
    const errBox = qs('postFormError');
    errBox.innerText = '';
    const btn = qs('postSubmitBtn');
    const title = qs('postTitleInput').value.trim();
    const content = qs('postContentInput').value.trim();
    if (!title) { errBox.innerText = 'العنوان مطلوب'; return; }

    btn.disabled = true;
    btn.innerText = 'جاري الحفظ...';
    try {
      if (State.editingPostId) {
        const postId = State.editingPostId;
        const existing = State.posts.find(p => p.id === postId) || State.currentPost || {};
        let mediaUrl = existing.mediaUrl || null, mediaType = existing.mediaType || null, mediaPath = existing.mediaPath || null;
        if (State.pendingFile) {
          const uploaded = await uploadPostFile(postId, State.pendingFile);
          mediaUrl = uploaded.url; mediaType = uploaded.type; mediaPath = uploaded.path;
        }
        await updateDoc(doc(db, "posts", postId), { title, content, mediaUrl, mediaType, mediaPath, updatedAt: serverTimestamp() });
        if (PAGE === 'post') loadSinglePost(postId);
      } else {
        const docRef = await addDoc(collection(db, "posts"), {
          title, content,
          mediaUrl: null, mediaType: null, mediaPath: null,
          authorId: State.user.uid,
          authorName: State.profile?.name || 'مشرف',
          likesCount: 0, likedBy: [], commentsCount: 0,
          createdAt: serverTimestamp()
        });
        if (State.pendingFile) {
          const uploaded = await uploadPostFile(docRef.id, State.pendingFile);
          await updateDoc(docRef, { mediaUrl: uploaded.url, mediaType: uploaded.type, mediaPath: uploaded.path });
        }
      }
      UI.closeModal('postFormModal');
    } catch (err) {
      errBox.innerText = 'حدث خطأ: ' + err.message;
    } finally {
      btn.disabled = false;
      btn.innerText = State.editingPostId ? 'حفظ التعديلات' : 'نشر';
    }
  }
};

async function uploadPostFile(postId, file) {
  const path = `posts/${postId}/${Date.now()}_${file.name}`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file);
  const url = await getDownloadURL(storageRef);
  let type = 'file';
  if (file.type.startsWith('image/')) type = 'image';
  else if (file.type.startsWith('video/')) type = 'video';
  return { url, type, path };
}

// ---------------------------------------------------------------------
// Single post page (post.html)
// ---------------------------------------------------------------------
let commentsUnsub = null;

async function loadSinglePost(postId) {
  const mount = qs('postDetailMount');
  if (!mount) return;
  try {
    const snap = await getDoc(doc(db, "posts", postId));
    if (!snap.exists()) {
      mount.innerHTML = `<div class="empty-state"><i class="fa-solid fa-ghost"></i>هذا المنشور غير موجود أو تم حذفه</div>`;
      return;
    }
    const post = { id: snap.id, ...snap.data() };
    State.currentPost = post;
    document.title = `${post.title} | Anime Mods`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', (post.content || post.title || '').slice(0, 150));
    renderPostDetail(post);

    if (commentsUnsub) commentsUnsub();
    const q = query(collection(db, "posts", postId, "comments"), orderBy("createdAt", "asc"));
    commentsUnsub = onSnapshot(q, (csnap) => {
      renderComments(csnap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
  } catch (err) {
    mount.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i>تعذر تحميل المنشور، تحقق من اتصالك بالإنترنت</div>`;
  }
}

function renderPostDetail(post) {
  const liked = State.user && (post.likedBy || []).includes(State.user.uid);
  let mediaBlock = '';
  if (post.mediaUrl && post.mediaType === 'image') {
    mediaBlock = `<div class="post-detail-media"><img src="${post.mediaUrl}" alt="${escapeHtml(post.title)}"></div>`;
  } else if (post.mediaUrl && post.mediaType === 'video') {
    mediaBlock = `<div class="post-detail-media"><video src="${post.mediaUrl}" controls></video></div>`;
  } else if (post.mediaUrl) {
    mediaBlock = `<div class="file-download-card"><i class="fa-solid fa-file-arrow-down"></i>
      <div style="flex:1;"><div style="font-weight:700;">ملف مرفق</div><div style="font-size:.8rem;color:var(--text-muted);">اضغط للتنزيل</div></div>
      <a class="btn btn-ghost btn-sm" href="${post.mediaUrl}" target="_blank" rel="noopener">تنزيل</a>
    </div>`;
  }
  const adminBtns = isAdmin() ? `
    <button class="btn btn-ghost btn-sm" onclick="PostForm.openEdit('${post.id}')"><i class="fa-solid fa-pen"></i> تعديل</button>
    <button class="btn btn-danger btn-sm" onclick="PostForm.remove('${post.id}')"><i class="fa-solid fa-trash"></i> حذف</button>` : '';

  qs('postDetailMount').innerHTML = `
    <a class="back-link" href="index.html"><i class="fa-solid fa-arrow-right"></i> رجوع للرئيسية</a>
    <div class="post-detail-header">
      <h1 style="font-size:1.5rem;font-weight:900;">${escapeHtml(post.title||'')}</h1>
    </div>
    <div class="post-author-line">بواسطة ${escapeHtml(post.authorName||'مشرف')} · ${timeAgo(post.createdAt)}</div>
    ${mediaBlock}
    <div class="post-content-text">${escapeHtml(post.content||'')}</div>
    <div class="post-actions-row">
      <div class="action-chip ${liked?'liked':''}" onclick="PostDetail.toggleLike('${post.id}')"><i class="fa-solid fa-heart"></i> ${post.likesCount||0}</div>
      <div class="action-chip"><i class="fa-solid fa-comment"></i> ${post.commentsCount||0}</div>
      ${adminBtns}
    </div>
    <h3 style="font-size:1rem;font-weight:800;margin-bottom:14px;">التعليقات</h3>
    <div id="commentsList" class="comments-list"></div>
    <form class="comment-input-row" onsubmit="PostDetail.submitComment(event,'${post.id}')">
      <input type="text" id="commentInput" placeholder="${State.user ? 'اكتب تعليقاً...' : 'سجل الدخول للتعليق'}" ${State.user?'':'disabled'}>
      <button type="submit" class="btn btn-primary btn-sm" ${State.user?'':'disabled'}><i class="fa-solid fa-paper-plane"></i></button>
    </form>
  `;
}

function renderComments(comments) {
  const list = qs('commentsList');
  if (!list) return;
  if (!comments.length) {
    list.innerHTML = `<div style="color:var(--text-muted);font-size:.85rem;text-align:center;padding:10px 0;">لا توجد تعليقات بعد، كن أول من يعلق!</div>`;
    return;
  }
  list.innerHTML = comments.map(c => `
    <div class="comment-item">
      <div class="user-avatar" style="width:32px;height:32px;font-size:.75rem;">${(c.authorName||'U').charAt(0).toUpperCase()}</div>
      <div class="comment-body">
        <div class="comment-author">${escapeHtml(c.authorName||'مستخدم')}</div>
        <div class="comment-text">${escapeHtml(c.text||'')}</div>
        <div class="comment-time">${timeAgo(c.createdAt)}</div>
      </div>
    </div>
  `).join('');
}

window.PostDetail = {
  async toggleLike(postId) {
    if (!State.user) { UI.showModal('authModal'); return; }
    const post = State.currentPost && State.currentPost.id === postId ? State.currentPost : State.posts.find(p => p.id === postId);
    if (!post) return;
    const liked = (post.likedBy || []).includes(State.user.uid);
    try {
      await updateDoc(doc(db, "posts", postId), {
        likedBy: liked ? arrayRemove(State.user.uid) : arrayUnion(State.user.uid),
        likesCount: increment(liked ? -1 : 1)
      });
      if (State.currentPost && State.currentPost.id === postId) {
        State.currentPost.likedBy = liked ? (post.likedBy||[]).filter(u=>u!==State.user.uid) : [...(post.likedBy||[]), State.user.uid];
        State.currentPost.likesCount = (post.likesCount||0) + (liked ? -1 : 1);
        renderPostDetail(State.currentPost);
      }
    } catch (err) { console.error(err); }
  },
  async submitComment(e, postId) {
    e.preventDefault();
    if (!State.user) { UI.showModal('authModal'); return; }
    const input = qs('commentInput');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    try {
      await addDoc(collection(db, "posts", postId, "comments"), {
        text, authorId: State.user.uid, authorName: State.profile?.name || 'مستخدم',
        createdAt: serverTimestamp()
      });
      await updateDoc(doc(db, "posts", postId), { commentsCount: increment(1) });
    } catch (err) { alert('تعذر إرسال التعليق: ' + err.message); }
  }
};

// ---------------------------------------------------------------------
// Profile page
// ---------------------------------------------------------------------
function renderProfilePage() {
  const mount = qs('profileMount');
  if (!mount) return;
  if (!State.user) {
    mount.innerHTML = `
      <div class="empty-state">
        <i class="fa-solid fa-user-lock"></i>
        سجل دخولك لعرض ملفك الشخصي
        <div style="margin-top:16px;"><button class="btn btn-primary" onclick="UI.showModal('authModal')">تسجيل الدخول</button></div>
      </div>`;
    return;
  }
  mount.innerHTML = `
    <div style="background:var(--bg-card);padding:25px;border-radius:var(--radius-md);border:1px solid var(--border-glass);max-width:480px;">
      <p><strong>الاسم:</strong> ${escapeHtml(State.profile?.name || 'زائر')}</p>
      <p style="margin-top:10px;"><strong>البريد الإلكتروني:</strong> ${escapeHtml(State.profile?.email || '')}</p>
      <p style="margin-top:10px;"><strong>الصلاحية:</strong> ${isAdmin() ? 'مشرف' : 'قارئ'}</p>
    </div>
  `;
}

// ---------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------
if (PAGE === 'home' || PAGE === 'latest') {
  subscribePosts();
} else if (PAGE === 'post') {
  const postId = new URLSearchParams(window.location.search).get('id');
  if (postId) loadSinglePost(postId);
  else qs('postDetailMount').innerHTML = `<div class="empty-state"><i class="fa-solid fa-ghost"></i>لم يتم تحديد منشور</div>`;
  appBooted = true;
} else {
  appBooted = true;
}

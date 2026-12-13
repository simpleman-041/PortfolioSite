// content.json に変更がある場合だけ、build_content.py と同じ構造で掲載欄を更新する。
// 保存版を使える場合はフォーカス、画像の読み込み状態、写真のアニメーションを維持する。
async function matchesSnapshot(data) {
  const saved = document.getElementById("top")?.dataset.contentSha256;
  if (!saved || !globalThis.crypto?.subtle) return false;
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return hex === saved;
}

// タグ名 tag と任意のクラス名・表示文字列から、まだページに追加していない要素を返す。
// textContent を使い、データ中の山括弧などをHTMLのタグとして解釈させない。
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// raw がホスト名付きのHTTP(S) URLなら正規化したURLを返す。無効な値なら null を返し、リンクの生成を省く。
function safeUrl(raw) {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw.trim());
    return ["https:", "http:"].includes(url.protocol) && url.hostname ? url.href : null;
  } catch {
    return null;
  }
}

// email をURL向けにエンコードし、宛先を入力済みのGmail作成URLを返す。未設定なら null。
function gmailComposeUrl(email) {
  return email ? "https://mail.google.com/mail/u/0/?tf=cm&to=" + encodeURIComponent(email) : null;
}

// URLを登録したリンクだけを並べる。海岸ではアイコン、作品では読み上げ用の作品名を添える。
function renderLinks(links, { email, projectName, imageSizes, icons = false }) {
  const anchors = document.createDocumentFragment();
  for (const { label, url, contact, icon } of links) {
    const destination = contact === "email" ? gmailComposeUrl(email) : safeUrl(url);
    if (!destination) continue;
    const link = element("a", "external-link");
    if (projectName) link.setAttribute("aria-label", projectName + " の " + label);
    if (icon && icons) {
      link.classList.add("service-icon");
      link.title = label;
      link.append(image(icon, label, imageSizes));
    } else {
      link.textContent = label;
    }
    link.href = destination;
    anchors.append(link);
  }
  return anchors;
}

// 画像パス src と代替文 alt から img 要素を返す。imageSizes の幅・高さを先に使い、読み込み前にも縦横比を確保する。
function image(src, alt, imageSizes) {
  const img = element("img");
  img.alt = alt;
  img.loading = "lazy";
  img.decoding = "async";
  const size = imageSizes?.[src];
  if (Array.isArray(size) && size.length === 2 && size.every(value => Number.isSafeInteger(value) && value > 0)) {
    [img.width, img.height] = size;
  }
  img.src = src;
  return img;
}

function renderDetails(details) {
  const rows = document.createDocumentFragment();
  for (const { label, value } of details) {
    const row = element("div");
    row.append(element("dt", "", label), element("dd", "", value));
    rows.append(row);
  }
  return rows;
}

// 写真の position をCSSの配置クラスにつなげる。
function renderPhotos(photos, imageSizes) {
  const frames = document.createDocumentFragment();
  for (const photo of photos) {
    const frame = element("figure", "collage-" + photo.position);
    frame.append(image(photo.src, photo.alt, imageSizes));
    if (photo.caption) {
      const caption = element("figcaption", "", photo.caption);
      caption.lang = "en";
      frame.append(caption);
    }
    frames.append(frame);
  }
  return frames;
}

function renderProjects(projects, imageSizes) {
  const articles = document.createDocumentFragment();
  for (const project of projects) {
    const article = element("article", "project");
    const layout = element("div", "project-layout content-width");
    const picture = element("div", "project-picture");
    if (project.imageLayout === "portrait") picture.classList.add("portrait");
    picture.append(image(project.image, project.alt, imageSizes));

    const copy = element("div", "project-copy");
    const title = element("h3", "project-title");
    const label = element("p", "project-label");
    label.append(
      element("span", "project-number", project.number),
      element("span", "project-category", project.category)
    );
    title.append(element("span", "project-name", project.name));
    if (project.subtitle) title.append(element("span", "project-subtitle", "―" + project.subtitle));

    const tags = element("ul", "project-tags");
    for (const tag of project.tags) tags.append(element("li", "", tag));
    const links = element("div", "project-links");
    links.append(renderLinks(project.links, { projectName: project.name }));
    links.hidden = !links.childElementCount;
    copy.append(label, title, element("p", "project-description", project.description), tags, links);

    layout.append(copy, picture);
    article.append(layout);
    articles.append(article);
  }
  return articles;
}

function renderEmail(email) {
  const destination = gmailComposeUrl(email);
  const contact = destination
    ? element("a", "email-pill", email)
    : element("span", "email-pill", "メール連絡先は準備中");
  if (destination) contact.href = destination;
  return contact;
}

// すべての組み立てと対象要素の確認が済むまでは保存版に触れない。
// 親要素は journey.js が参照しているため、その子だけを一括で更新する。
function updateContent({ profile, projects, contact, imageSizes }) {
  const bio = document.createDocumentFragment();
  for (const paragraph of profile.bio) bio.append(element("p", "", paragraph));
  const fields = {
    "profile-title": profile.name,
    "profile-role": profile.role,
    "profile-links": renderLinks(profile.links, { email: contact.email, imageSizes, icons: true }),
    "about-name-en": profile.aboutNameEn ?? profile.name,
    "about-name": profile.nameJa,
    "about-photos": renderPhotos(profile.photos, imageSizes),
    "about-details": renderDetails(profile.details),
    "about-bio": bio,
    "project-list": renderProjects(projects, imageSizes),
    "contact-message": contact.message,
    "contact-email": renderEmail(contact.email)
  };
  const updates = Object.entries(fields).map(([id, content]) => {
    const target = document.getElementById(id);
    if (!target) throw new Error("Missing portfolio field: " + id);
    return { target, content };
  });
  for (const { target, content } of updates) {
    if (typeof content === "string" && target.textContent === content) continue;
    target.replaceChildren(content);
    if (target.id === "profile-links") target.hidden = !target.childElementCount;
  }
}

// 画像は img/ 配下の相対パス、写真の位置名はCSSクラスに使える形式に絞る。
function validate(data) {
  const text = value => typeof value === "string";
  const hasText = (item, ...keys) => keys.every(key => text(item?.[key]));
  const list = (items, check) => Array.isArray(items) && items.every(check);
  const asset = src => text(src) && /^img\/[\w./-]+$/.test(src) && !src.split("/").includes("..");
  const link = item => hasText(item, "label", "url");
  const profileLink = item => hasText(item, "label") && (item.contact === "email" || text(item.url))
    && (item.icon == null || asset(item.icon));
  const photo = item => hasText(item, "position", "alt") && /^[a-z-]+$/.test(item.position)
    && asset(item.src) && (item.caption == null || text(item.caption));
  const project = item => hasText(item, "name", "subtitle", "number", "category", "description", "alt")
    && asset(item.image) && list(item.tags, text) && list(item.links, link);

  const { profile, projects, contact } = data ?? {};
  return hasText(profile, "name", "nameJa", "role")
    && (profile.aboutNameEn == null || text(profile.aboutNameEn))
    && list(profile.links, profileLink)
    && list(profile.details, item => hasText(item, "label", "value"))
    && list(profile.bio, text) && list(profile.photos, photo)
    && list(projects, project) && hasText(contact, "message")
    && (contact.email == null || contact.email === ""
      || (text(contact.email) && /^[^\s<>@]+@[^\s<>@]+$/.test(contact.email)));
}

try {
  const response = await fetch("./src/content.json");
  if (!response.ok) throw new Error("Content request failed: " + response.status);
  const data = await response.json();
  if (!validate(data)) throw new Error("Invalid portfolio content format");
  // 照合機能が利用できない環境でも、JSONの更新は反映する。
  const unchanged = await matchesSnapshot(data).catch(() => false);
  if (!unchanged) updateContent(data);
} catch (error) {
  if (location.protocol !== "file:") console.warn("Using the saved portfolio content.", error);
}

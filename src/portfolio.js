// content.json を読み込み、海岸・About・PROJECT・連絡先の掲載内容をDOMに組み立てる。
// index.html の保存版と同じ構造を使うため、CSSや journey.js はどちらの表示にも対応できる。
// DOM and link helpers
// 共通処理。id から対応する要素を探し、要素または null を返す。
const byId = (id) => document.getElementById(id);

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

// container に有効な links を追加する。email はGmail用、projectName は読み上げ名用、imageSizes はアイコンの寸法用。
// 海岸のアイコンと作品のテキストリンクをここで組み立て、空の欄は隠す。戻り値はない。
function renderLinks(container, links, { email, projectName, imageSizes } = {}) {
  for (const { label, url, contact, icon } of links) {
    const destination = contact === "email" ? gmailComposeUrl(email) : safeUrl(url);
    if (!destination) continue;
    const link = element("a", "external-link", label);
    if (projectName) link.setAttribute("aria-label", projectName + " の " + label);
    if (icon && container.id === "profile-links") {
      link.classList.add("service-icon");
      link.title = label;
      link.replaceChildren(image(icon, label, imageSizes));
    }
    link.href = destination;
    container.append(link);
  }
  container.hidden = container.childElementCount === 0;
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

// Profile, projects, and contact
// 掲載内容の描画。profile の名前・肩書き・詳細・写真と、email・imageSizes を各表示欄に反映する。戻り値はない。
function renderProfile(profile, email, imageSizes) {
  byId("profile-title").textContent = profile.name;
  byId("profile-role").textContent = profile.role;
  byId("about-name-en").textContent = profile.aboutNameEn ?? profile.name;
  byId("about-name").textContent = profile.nameJa;
  renderLinks(byId("profile-links"), profile.links, { email, imageSizes });

  for (const { label, value } of profile.details) {
    const row = element("div");
    row.append(element("dt", "", label), element("dd", "", value));
    byId("about-details").append(row);
  }
  for (const paragraph of profile.bio) {
    byId("about-bio").append(element("p", "", paragraph));
  }
  // 写真の position をCSSの配置クラスにつなげる。journey.js は置き換わった写真にも配置演出を設定できる。
  for (const photo of profile.photos) {
    const frame = element("figure", "collage-" + photo.position);
    frame.append(image(photo.src, photo.alt, imageSizes));
    if (photo.caption) {
      const caption = element("figcaption", "", photo.caption);
      caption.lang = "en";
      frame.append(caption);
    }
    byId("about-photos").append(frame);
  }
}

// projects の順に作品カードを作って一覧に追加する。imageSizes は画像寸法の対応表。戻り値はない。
function renderProjects(projects, imageSizes) {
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
    for (const tag of project.tags ?? []) tags.append(element("li", "", tag));
    const links = element("div", "project-links");
    renderLinks(links, project.links, { projectName: project.name });
    copy.append(label, title, element("p", "project-description", project.description), tags, links);

    layout.append(copy, picture);
    article.append(layout);
    byId("project-list").append(article);
  }
}

// message と email から連絡欄を描画する。メール未設定時は案内文を置く。戻り値はない。
function renderContact({ message, email }) {
  byId("contact-message").textContent = message;
  const destination = gmailComposeUrl(email);
  const contact = destination
    ? element("a", "email-pill", email)
    : element("span", "email-pill", "メール連絡先は準備中");
  if (destination) contact.href = destination;
  byId("contact-email").append(contact);
}

// Content validation
// 保存版を置き換える前に、data の必須項目や配列の型を検査する。条件を満たせば真、欠けていれば偽として扱える値を返す。
// 画像は img/ 配下の相対パスであることを確認し、位置名はCSSクラスに使える形式に絞る。
function validate(data) {
  const s = value => typeof value === "string";
  const list = (v, check) => Array.isArray(v) && v.every(check);
  const link = v => v && s(v.label) && s(v.url);
  const profileLink = v => link(v) || (v && s(v.label) && v.contact === "email");
  const asset = v => s(v) && /^img\/[\w./-]+$/.test(v) && !v.split("/").includes("..");
  const p = data?.profile;
  const c = data?.contact;

  return p && c && s(p.name) && s(p.nameJa) && s(p.role)
    && (p.aboutNameEn == null || s(p.aboutNameEn))
    && list(p.links, item => profileLink(item) && (item.icon == null || asset(item.icon)))
    && list(p.details, x => x && s(x.label) && s(x.value))
    && list(p.bio, s)
    && list(p.photos, x => x && s(x.position) && /^[a-z-]+$/.test(x.position) && asset(x.src)
         && s(x.alt) && (x.caption == null || s(x.caption)))
    && list(data.projects, x => x && s(x.name) && s(x.subtitle) && s(x.number) && s(x.category)
         && s(x.description) && asset(x.image) && s(x.alt) && list(x.tags, s) && list(x.links, link))
    && s(c.message) && (c.email == null || c.email === "" || (s(c.email) && /^[^\s<>@]+@[^\s<>@]+$/.test(c.email)));
}

// Load JSON over the saved HTML
// 読み込みと検証が済んでから既存の子要素を消す。これによりJSONが取得できない場合も保存版を表示でき、正常時は内容が重複しない。
try {
  const response = await fetch("./src/content.json");
  if (!response.ok) throw new Error("Content request failed: " + response.status);
  const data = await response.json();
  if (!validate(data)) throw new Error("Invalid portfolio content format");
  for (const id of [
    "profile-links",
    "about-details",
    "about-bio",
    "about-photos",
    "project-list",
    "contact-email"
  ]) {
    byId(id).replaceChildren();
  }
  renderProfile(data.profile, data.contact.email, data.imageSizes);
  renderProjects(data.projects, data.imageSizes);
  renderContact(data.contact);
} catch (error) {
  // Keep the checked-in HTML snapshot readable if JSON is unavailable.
  // No dummy menu, empty page, or request to reload.
  if (location.protocol !== "file:") console.warn("Using the saved portfolio content.", error);
}

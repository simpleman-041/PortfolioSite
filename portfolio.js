const byId = (id) => document.getElementById(id);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function safeUrl(raw) {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw.trim());
    return ["https:", "http:"].includes(url.protocol) && url.hostname ? url.href : null;
  } catch {
    return null;
  }
}

function renderLinks(container, links) {
  for (const { label, url } of links) {
    const destination = safeUrl(url);
    if (!destination) continue;
    const link = element("a", "external-link", label);
    link.href = destination;
    container.append(link);
  }
  container.hidden = container.childElementCount === 0;
}

function image(src, alt) {
  const img = element("img");
  img.src = src;
  img.alt = alt;
  img.loading = "lazy";
  img.decoding = "async";
  return img;
}

function renderProfile(profile) {
  byId("profile-title").textContent = profile.name;
  byId("profile-role").textContent = profile.role;
  byId("about-name-en").textContent = profile.aboutNameEn ?? profile.name;
  byId("about-name").textContent = profile.nameJa;
  renderLinks(byId("profile-links"), profile.links);
  byId("profile-placeholder-icons").hidden = !byId("profile-links").hidden;

  for (const { label, value } of profile.details) {
    const row = element("div");
    row.append(element("dt", "", label), element("dd", "", value));
    byId("about-details").append(row);
  }
  for (const paragraph of profile.bio) {
    byId("about-bio").append(element("p", "", paragraph));
  }
  for (const photo of profile.photos) {
    const frame = element("figure", "collage-" + photo.position);
    frame.append(image(photo.src, photo.alt));
    if (photo.caption) {
      const caption = element("figcaption", "", photo.caption);
      caption.lang = "en";
      frame.append(caption);
    }
    byId("about-photos").append(frame);
  }
}

function renderProjects(projects) {
  for (const project of projects) {
    const article = element("article", "project");
    const layout = element("div", "project-layout content-width");
    const picture = element("div", "project-picture");
    picture.append(image(project.image, project.alt));

    const copy = element("div", "project-copy");
    const title = element("h3", "project-title");
    const label = element("p", "project-label");
    label.append(element("span", "project-number", project.number), element("span", "project-category", project.category));
    title.append(element("span", "project-name", project.name));
    if (project.subtitle) title.append(element("span", "project-subtitle", "―" + project.subtitle));
    const tags = element("ul", "project-tags");
    for (const tag of project.tags ?? []) tags.append(element("li", "", tag));
    const links = element("div", "project-links");
    renderLinks(links, project.links);
    if (links.childElementCount === 0) {
      for (const name of project.buttons ?? []) {
        const placeholder = element("span", "external-link pending-link", name);
        placeholder.setAttribute("role", "link");
        placeholder.setAttribute("aria-disabled", "true");
        placeholder.title = "リンク先は未設定";
        links.append(placeholder);
      }
      links.hidden = links.childElementCount === 0;
    }
    copy.append(label, title, element("p", "project-description", project.description), tags, links);

    layout.append(copy, picture);
    article.append(layout);
    byId("project-list").append(article);
  }
}

function renderContact({ message, email }) {
  byId("contact-message").textContent = message;
  const contact = email
    ? element("a", "email-pill", email)
    : element("span", "email-pill", "メール連絡先は準備中");
  if (email) contact.href = "mailto:" + email;
  byId("contact-email").append(contact);
}

function validate(data) {
  const s = value => typeof value === "string";
  const list = (v, check) => Array.isArray(v) && v.every(check);
  const link = v => v && s(v.label) && s(v.url);
  const asset = v => s(v) && /^img\/[\w./-]+$/.test(v) && !v.split("/").includes("..");
  const p = data?.profile, c = data?.contact;
  return p && c && s(p.name) && s(p.nameJa) && s(p.role)
    && (p.aboutNameEn == null || s(p.aboutNameEn))
    && list(p.links, link)
    && list(p.details, x => x && s(x.label) && s(x.value))
    && list(p.bio, s)
    && list(p.photos, x => x && s(x.position) && /^[a-z-]+$/.test(x.position) && asset(x.src)
         && s(x.alt) && (x.caption == null || s(x.caption)))
    && list(data.projects, x => x && s(x.name) && s(x.subtitle) && s(x.number) && s(x.category)
         && s(x.description) && asset(x.image) && s(x.alt) && list(x.tags, s) && list(x.buttons, s) && list(x.links, link))
    && s(c.message) && (c.email == null || c.email === "" || (s(c.email) && /^[^\s<>@]+@[^\s<>@]+$/.test(c.email)));
}

try {
  const response = await fetch("./content.json");
  if (!response.ok) throw new Error("Content request failed: " + response.status);
  const data = await response.json();
  if (!validate(data)) throw new Error("Invalid portfolio content format");
  for (const id of ["profile-links","about-details","about-bio","about-photos","project-list","contact-email"]) {
    byId(id).replaceChildren();
  }
  renderProfile(data.profile);
  renderProjects(data.projects);
  renderContact(data.contact);
} catch (error) {
  // Keep the checked-in HTML snapshot readable if JSON is unavailable.
  // No dummy menu, empty page, or request to reload.
  if (location.protocol !== "file:") console.warn("Using the saved portfolio content.", error);
}

const icons = {
  cloud: '<path d="M6.5 19a5 5 0 0 1-1-9.9 7 7 0 0 1 13.6 1.7A4.2 4.2 0 0 1 18 19Z"/>',
  motor: '<path d="M5 11h8l9-3-4 7H6zM5 13H2V9h3zM2 19q2-2 5 0t5 0 5 0 5 0"/>',
  sail: '<path d="M3 17h18l-3 4H7zM11 3v11H4zM14 5v9h6z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  set: '<path d="M2 16h20M5 20h14M6 16a6 6 0 0 1 12 0M12 2v4m-8 1 2 2m12 0 2-2M2 12h1m18 0h1"/>',
  settings:
    '<path d="M3 6h8m4 0h6M3 12h3m4 0h11M3 18h11m4 0h3"/><circle cx="13" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  shrink: '<path d="M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6"/>',
  eye: '<path d="M1.5 12S5 5 12 5s10.5 7 10.5 7S19 19 12 19 1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  crest: '<path d="M2 19c5 0 6-9 12-9 4 0 5 3 4 5-1-1-4-1-4 1 0 2 3 3 8 3M19 2v2m-4.5-.5 1 1.7m8-1.7-1 1.7M16.5 7.5a2.5 2.5 0 0 1 5 0"/>',
  bolt: '<path d="M6.5 15a4.5 4.5 0 0 1-.6-8.9 6.5 6.5 0 0 1 12.5 1.6A3.8 3.8 0 0 1 18 15M12.5 11l-3 5h4l-3 5.5"/>',
  reset: '<path d="M3.5 4v6h6m-6 0a8.5 8.5 0 1 1 1.6 7"/>',
}
export const icon = (name) =>
  '<svg viewBox="0 0 24 24" stroke-width="1.8" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  icons[name] +
  '</svg>'
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))

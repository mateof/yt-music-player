const sharp = require('sharp')
const out = process.argv[2]
const grad = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff4d3d"/><stop offset="1" stop-color="#e2167a"/></linearGradient></defs>`
// Glifo del favicon (viewBox 512). @capacitor/assets añade un inset del 16,7% al primer plano adaptativo.
// Uso: node generate-sources.cjs <dir> (requiere sharp) y después `npx @capacitor/assets generate --android --assetPath android/assets-src ...` (ver README)
const glyph = `<path d="M206 160v192l150-96z" fill="#fff"/><path d="M392 196a96 96 0 0 1 0 120" fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round" opacity=".9"/>`
const fg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512"><g transform="translate(256 256) scale(1.1) translate(-299 -256)">${glyph}</g></svg>`
const bg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">${grad}<rect width="512" height="512" fill="url(#g)"/></svg>`
const full = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">${grad}<rect width="512" height="512" fill="url(#g)"/><g transform="translate(256 256) scale(.8) translate(-299 -256)">${glyph}</g></svg>`
const splashIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${grad}<rect width="512" height="512" rx="120" fill="url(#g)"/><path d="M206 160v192l150-96z" fill="#fff"/><path d="M392 196a96 96 0 0 1 0 120" fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round" opacity=".9"/></svg>`
;(async () => {
  await sharp(Buffer.from(fg)).png().toFile(`${out}/icon-foreground.png`)
  await sharp(Buffer.from(bg)).png().toFile(`${out}/icon-background.png`)
  await sharp(Buffer.from(full)).png().toFile(`${out}/icon-only.png`)
  const icon = await sharp(Buffer.from(splashIcon)).resize(560, 560).png().toBuffer()
  for (const name of ['splash.png', 'splash-dark.png'])
    await sharp({ create: { width: 2732, height: 2732, channels: 4, background: '#141012' } }).composite([{ input: icon, gravity: 'center' }]).png().toFile(`${out}/${name}`)
})()

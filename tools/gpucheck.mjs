import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--window-size=1440,900', '--mute-audio', '--autoplay-policy=user-gesture-required'],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto('about:blank');
const info = await page.evaluate(() => {
  const c = document.createElement('canvas'); const gl = c.getContext('webgl2');
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  return { r: gl.getParameter(d.UNMASKED_RENDERER_WEBGL), v: gl.getParameter(gl.VERSION), float: !!gl.getExtension('EXT_color_buffer_float'), flin: !!gl.getExtension('OES_texture_float_linear') };
});
console.log(JSON.stringify(info));
await browser.close();

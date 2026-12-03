import { detectBrowser, detectPlatform } from './platform';
import { UA } from './user-agents.testing';


describe('detecção do aparelho', () => {
  it('reconhece Android, iPhone e PC', () => {
    expect(detectPlatform(UA.androidChrome)).toBe('android');
    expect(detectPlatform(UA.androidSamsung)).toBe('android');
    expect(detectPlatform(UA.iphone)).toBe('ios');
    expect(detectPlatform(UA.windowsChrome)).toBe('desktop');
    expect(detectPlatform(UA.macSafari, 0)).toBe('desktop');
  });

  it('iPad que finge ser Mac (tela de toque) conta como iPhone/iPad', () => {
    expect(detectPlatform(UA.ipadAsMac, 5)).toBe('ios');
  });

  it('reconhece o navegador', () => {
    expect(detectBrowser(UA.androidChrome)).toBe('chrome');
    expect(detectBrowser(UA.androidSamsung)).toBe('samsung');
    expect(detectBrowser(UA.windowsEdge)).toBe('edge');
    expect(detectBrowser(UA.macSafari)).toBe('safari');
    expect(detectBrowser(UA.linuxFirefox)).toBe('firefox');
    expect(detectBrowser(UA.iphone)).toBe('safari');
  });
});

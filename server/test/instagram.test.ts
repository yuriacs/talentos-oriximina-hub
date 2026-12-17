import { describe, expect, it } from 'vitest';
import { isInstagramCdn, parseInstagramUrl, readEmbedPage, readPostPage, titleFromCaption } from '../src/instagram.js';

describe('leitura de postagens do Instagram', () => {
  it('aceita só links de post/reel do Instagram', () => {
    expect(parseInstagramUrl('https://www.instagram.com/p/DAbc123xyz/?igsh=abc')).toEqual({
      url: 'https://www.instagram.com/p/DAbc123xyz/', code: 'DAbc123xyz',
    });
    expect(parseInstagramUrl('https://instagram.com/semju/reel/Cxyz98765/')?.url).toBe('https://www.instagram.com/reel/Cxyz98765/');
    expect(parseInstagramUrl('https://www.instagram.com/reels/Cxyz98765')?.url).toBe('https://www.instagram.com/reel/Cxyz98765/');
    expect(parseInstagramUrl('https://www.instagram.com/semju/')).toBeNull();
    expect(parseInstagramUrl('https://evil.com/p/DAbc123xyz/')).toBeNull();
    expect(parseInstagramUrl('https://instagram.com.evil.com/p/DAbc123xyz/')).toBeNull();
    expect(parseInstagramUrl('javascript:alert(1)')).toBeNull();
  });

  it('lê legenda, imagem e data das metatags da página do post', () => {
    const html = `<head>
      <meta property="og:image" content="https://scontent.cdninstagram.com/v/t51/123.jpg?a=1&amp;b=2" />
      <meta property="og:title" content="SEMJU Oriximin&#xe1; on Instagram: &quot;Inscri&#xe7;&#xf5;es abertas para o Jovem Aprendiz!&#10;Saiba mais no link #juventude&quot;" />
      <meta property="og:description" content="120 likes, 4 comments - semju on November 30, 2026: &quot;Inscri&#xe7;&#xf5;es abertas&quot;" />
    </head>`;
    const post = readPostPage(html);
    expect(post.caption).toBe('Inscrições abertas para o Jovem Aprendiz!\nSaiba mais no link #juventude');
    expect(post.image).toBe('https://scontent.cdninstagram.com/v/t51/123.jpg?a=1&b=2');
    expect(post.publishedAt).toBe('2026-11-30T12:00:00.000Z');
  });

  it('lê a página de incorporação quando a do post não tem os dados', () => {
    const html = `<img class="EmbeddedMediaImage" alt="" src="https://scontent.fbcdn.net/x.jpg?x=1&amp;y=2" />
      <div class="Caption"><a class="CaptionUsername" href="#">semju</a><br />Festival de cultura jovem<br />#oriximina<div class="CaptionComments"></div></div>`;
    expect(readEmbedPage(html)).toEqual({ caption: 'Festival de cultura jovem\n#oriximina', image: 'https://scontent.fbcdn.net/x.jpg?x=1&y=2' });
  });

  it('usa a primeira linha útil da legenda como título, com no máximo 140 caracteres', () => {
    expect(titleFromCaption('#semju #juventude\n\nOficina de empreendedorismo\nDetalhes...')).toBe('Oficina de empreendedorismo');
    const long = titleFromCaption('palavra '.repeat(40));
    expect(long.length).toBeLessThanOrEqual(141);
    expect(long.endsWith('…')).toBe(true);
  });

  it('só baixa imagens do CDN do Instagram', () => {
    expect(isInstagramCdn('https://scontent-gru2-1.cdninstagram.com/a.jpg')).toBe(true);
    expect(isInstagramCdn('https://scontent.xx.fbcdn.net/a.jpg')).toBe(true);
    expect(isInstagramCdn('http://scontent.cdninstagram.com/a.jpg')).toBe(false);
    expect(isInstagramCdn('http://169.254.169.254/latest')).toBe(false);
    expect(isInstagramCdn('https://cdninstagram.com.evil.com/a.jpg')).toBe(false);
  });
});

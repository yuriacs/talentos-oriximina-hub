// Notícias da SEMJU: só administradores. Lê a postagem do Instagram e guarda
// as imagens em uploads/news/ (as notícias em si são gravadas pela rota
// /api/db, protegida pelas regras RLS da tabela news_posts).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import { requireAdmin } from './admin.js';
import { downloadImage, fetchInstagramPost, parseInstagramUrl, titleFromCaption } from '../instagram.js';

const MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
};
const NEWS_FILE = /^news\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

async function saveImage(bytes: Buffer, type: string, prefix: string) {
  const ext = IMAGE_TYPES[type] ?? 'jpg';
  const relative = `news/${prefix}-${crypto.randomUUID()}.${ext}`;
  const target = path.join(config.uploadsDir, ...relative.split('/'));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, bytes);
  return { path: relative, publicUrl: `/uploads/${relative}` };
}

export async function newsRoutes(app: FastifyInstance) {
  // Lê título, data e imagem de uma postagem do Instagram
  app.post<{ Body: { url?: string } }>('/api/admin/news/preview', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return;
    const parsed = parseInstagramUrl(String(request.body?.url ?? ''));
    if (!parsed) {
      return reply.code(400).send({ message: 'Cole o link de uma postagem do Instagram (instagram.com/p/... ou /reel/...).' });
    }

    const post = await fetchInstagramPost(parsed.url);
    const image = post.image ? await downloadImage(post.image, MAX_BYTES) : null;
    const saved = image && IMAGE_TYPES[image.type] ? await saveImage(image.bytes, image.type, parsed.code) : null;

    return {
      url: parsed.url,
      title: post.caption ? titleFromCaption(post.caption) : null,
      caption: post.caption,
      image_url: saved?.publicUrl ?? null,
      image_path: saved?.path ?? null,
      published_at: post.publishedAt,
    };
  });

  // Imagem enviada manualmente pelo admin
  app.post('/api/admin/news/image', async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return;
    const file = await request.file({ limits: { fileSize: MAX_BYTES, files: 1 } });
    if (!file) return reply.code(400).send({ message: 'Nenhum arquivo enviado' });
    if (!IMAGE_TYPES[file.mimetype]) return reply.code(400).send({ message: 'Envie uma imagem JPG, PNG, WEBP ou GIF' });
    const buffer = await file.toBuffer();
    if (file.file.truncated) return reply.code(400).send({ message: 'A imagem deve ter no máximo 5MB' });
    return saveImage(buffer, file.mimetype, 'manual');
  });

  // Apaga imagens que não serão mais usadas (notícia excluída ou imagem trocada)
  app.delete<{ Body: { paths?: string[] } }>('/api/admin/news/image', async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return;
    const paths = (request.body?.paths ?? []).map(String);
    if (paths.some((p) => !NEWS_FILE.test(p))) return reply.code(403).send({ message: 'Caminho de arquivo não permitido' });
    for (const p of paths) await fs.rm(path.join(config.uploadsDir, ...p.split('/')), { force: true });
    return { ok: true };
  });
}

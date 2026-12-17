import { useEffect, useRef, useState } from 'react';
import { db, newsApi } from '@/lib/api';
import type { Tables } from '@/lib/database.types';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { ExternalLink, ImagePlus, Instagram, Loader2, Newspaper, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';

type NewsPost = Tables<'news_posts'>;

interface Draft {
  url: string;
  title: string;
  imageUrl: string | null;
  imagePath: string | null;
  publishedAt: string; // yyyy-mm-dd
}

const today = () => new Date().toISOString().slice(0, 10);
const emptyDraft = (): Draft => ({ url: '', title: '', imageUrl: null, imagePath: null, publishedAt: today() });
const INSTAGRAM_POST = /^https?:\/\/(www\.|m\.)?instagram\.com\/([A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/[A-Za-z0-9_-]{5,}/i;

export default function AdminNews() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<NewsPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [fetching, setFetching] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const fetchPosts = async () => {
    const { data, error } = await db
      .from('news_posts')
      .select('*')
      .order('published_at', { ascending: false });
    setLoadError(error ? (/Tabela desconhecida/.test(error.message) ? 'missing_table' : error.message) : null);
    setPosts(data || []);
    setLoading(false);
  };

  useEffect(() => { fetchPosts(); }, []);

  const removeStoredImage = async (path: string | null) => {
    if (path) await newsApi.removeImages([path]);
  };

  const fetchFromInstagram = async () => {
    if (!INSTAGRAM_POST.test(draft.url.trim())) {
      toast.error('Cole o link de uma postagem do Instagram (instagram.com/p/... ou /reel/...).');
      return;
    }
    setFetching(true);
    const { data, error } = await newsApi.preview(draft.url.trim());
    setFetching(false);
    if (error || !data) {
      toast.error(error?.status === 400 ? error.message : 'Não foi possível acessar o Instagram agora. Preencha o título e envie a imagem manualmente.');
      return;
    }
    if (draft.imagePath && data.image_path) await removeStoredImage(draft.imagePath);
    setDraft((d) => ({
      ...d,
      url: data.url ?? d.url,
      title: data.title ?? d.title,
      imageUrl: data.image_url ?? d.imageUrl,
      imagePath: data.image_path ?? d.imagePath,
      publishedAt: data.published_at ? data.published_at.slice(0, 10) : d.publishedAt,
    }));
    if (data.title && data.image_url) toast.success('Título e imagem carregados do Instagram. Confira antes de salvar.');
    else if (data.title || data.image_url) toast.warning(`O Instagram não mostrou ${data.title ? 'a imagem' : 'a legenda'} deste post. Complete manualmente.`);
    else toast.warning('O Instagram não liberou os dados deste post. Preencha o título e envie a imagem manualmente.');
  };

  const uploadImage = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) { toast.error('Envie uma imagem JPG, PNG, WEBP ou GIF.'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('A imagem deve ter no máximo 5 MB.'); return; }
    setUploading(true);
    const { data, error } = await newsApi.uploadImage(file);
    setUploading(false);
    if (error || !data) { toast.error(`Erro ao enviar imagem: ${error?.message ?? 'tente de novo'}`); return; }
    await removeStoredImage(draft.imagePath);
    setDraft((d) => ({ ...d, imageUrl: data.publicUrl, imagePath: data.path }));
  };

  const resetDraft = async () => {
    await removeStoredImage(draft.imagePath);
    setDraft(emptyDraft());
  };

  const save = async () => {
    const url = draft.url.trim();
    const title = draft.title.trim();
    if (!INSTAGRAM_POST.test(url)) { toast.error('Informe o link da postagem do Instagram.'); return; }
    if (!title) { toast.error('Informe o título da notícia.'); return; }
    if (!draft.imageUrl) { toast.error('A notícia precisa de uma imagem.'); return; }
    setSaving(true);
    const { error } = await db.from('news_posts').insert({
      instagram_url: url,
      title,
      image_url: draft.imageUrl,
      image_path: draft.imagePath,
      published_at: new Date(`${draft.publishedAt}T12:00:00`).toISOString(),
      created_by: user?.id ?? null,
    });
    setSaving(false);
    if (error) {
      toast.error(error.code === '23505' ? 'Esta postagem já foi adicionada.' : `Erro ao salvar: ${error.message}`);
      return;
    }
    toast.success('Notícia publicada no carrossel.');
    setDraft(emptyDraft());
    fetchPosts();
  };

  const toggleActive = async (post: NewsPost) => {
    const { error } = await db.from('news_posts').update({ is_active: !post.is_active }).eq('id', post.id);
    if (error) { toast.error(error.message); return; }
    setPosts((ps) => ps.map((p) => (p.id === post.id ? { ...p, is_active: !p.is_active } : p)));
  };

  const deletePost = async (post: NewsPost) => {
    const { error } = await db.from('news_posts').delete().eq('id', post.id);
    if (error) { toast.error(error.message); return; }
    await removeStoredImage(post.image_path);
    setPosts((ps) => ps.filter((p) => p.id !== post.id));
    toast.success('Notícia removida.');
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64"><p className="text-muted-foreground">Carregando...</p></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Notícias da SEMJU</h1>
        <p className="text-muted-foreground">Postagens do Instagram exibidas no carrossel da página inicial.</p>
      </div>

      {loadError && (
        <Card className="border-destructive/50">
          <CardHeader>
            <CardTitle className="text-lg">
              {loadError === 'missing_table' ? 'O banco de dados ainda não tem a tabela de notícias' : 'Erro ao carregar as notícias'}
            </CardTitle>
            <CardDescription>
              {loadError === 'missing_table'
                ? 'Rode as migrações do servidor (db/migrations/20261202120000_news_posts.sql) e reinicie a API.'
                : loadError}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2"><Instagram className="h-5 w-5" /> Adicionar postagem</CardTitle>
          <CardDescription>Cole o link do post e clique em “Buscar”. O título e a imagem são preenchidos automaticamente e podem ser ajustados.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="news-url">Link da postagem</Label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                id="news-url"
                placeholder="https://www.instagram.com/p/..."
                value={draft.url}
                onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fetchFromInstagram(); } }}
              />
              <Button onClick={fetchFromInstagram} disabled={fetching || !draft.url.trim()} className="gap-2 shrink-0">
                {fetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                Buscar do Instagram
              </Button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-[200px_1fr]">
            <div className="space-y-2">
              <Label>Imagem</Label>
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="relative aspect-square w-full overflow-hidden rounded-lg border border-dashed border-border bg-muted/40 flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"
              >
                {uploading ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : draft.imageUrl ? (
                  <img src={draft.imageUrl} alt="Prévia da imagem" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <span className="flex flex-col items-center gap-1 text-xs"><ImagePlus className="h-6 w-6" /> Enviar imagem</span>
                )}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadImage(f); e.target.value = ''; }}
              />
              {draft.imageUrl && <p className="text-xs text-muted-foreground">Clique na imagem para trocar.</p>}
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="news-title">Título</Label>
                <Textarea
                  id="news-title"
                  rows={3}
                  maxLength={300}
                  placeholder="Título que aparece no carrossel"
                  value={draft.title}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                />
              </div>
              <div className="space-y-2 max-w-xs">
                <Label htmlFor="news-date">Data da postagem</Label>
                <Input
                  id="news-date"
                  type="date"
                  value={draft.publishedAt}
                  onChange={(e) => setDraft((d) => ({ ...d, publishedAt: e.target.value || today() }))}
                />
              </div>
              <div className="flex gap-2">
                <Button onClick={save} disabled={saving || uploading || fetching}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Publicar no carrossel
                </Button>
                <Button variant="ghost" onClick={resetDraft} disabled={saving}>Limpar</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold">Publicadas ({posts.length})</h2>
        {posts.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-muted-foreground flex flex-col items-center gap-2">
            <Newspaper className="h-8 w-8" /> Nenhuma notícia ainda.
          </CardContent></Card>
        ) : (
          <div className="grid gap-3">
            {posts.map((post) => (
              <Card key={post.id} className={post.is_active ? '' : 'opacity-60'}>
                <CardContent className="p-3 flex items-center gap-4">
                  <img src={post.image_url} alt="" className="h-16 w-16 rounded-md object-cover shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium line-clamp-2">{post.title}</p>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
                      <span>{new Date(post.published_at).toLocaleDateString('pt-BR')}</span>
                      {!post.is_active && <Badge variant="secondary">Oculta</Badge>}
                      <a href={post.instagram_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-foreground">
                        Instagram <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Switch checked={post.is_active} onCheckedChange={() => toggleActive(post)} aria-label="Exibir no carrossel" />
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label="Excluir notícia"><Trash2 className="h-4 w-4" /></Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Excluir esta notícia?</AlertDialogTitle>
                          <AlertDialogDescription>Ela sai do carrossel e a imagem salva é apagada. A postagem no Instagram não é afetada.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => deletePost(post)}>Excluir</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

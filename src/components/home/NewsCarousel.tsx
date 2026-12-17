import { useEffect, useState } from 'react';
import { db } from '@/lib/api';
import type { Tables } from '@/lib/database.types';
import {
  Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi,
} from '@/components/ui/carousel';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ArrowUpRight, Instagram } from 'lucide-react';

type NewsPost = Pick<Tables<'news_posts'>, 'id' | 'title' | 'image_url' | 'instagram_url' | 'published_at'>;

const AUTOPLAY_MS = 6000;
// Link do perfil da SEMJU no Instagram; o botão "Seguir" só aparece quando preenchido.
const SEMJU_INSTAGRAM: string | null = null;

export function NewsCarousel() {
  const [posts, setPosts] = useState<NewsPost[]>([]);
  const [api, setApi] = useState<CarouselApi>();
  const [selected, setSelected] = useState(0);
  const [snapCount, setSnapCount] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    db
      .from('news_posts')
      .select('id, title, image_url, instagram_url, published_at')
      .eq('is_active', true)
      .order('published_at', { ascending: false })
      .limit(12)
      .then(({ data }) => setPosts((data as NewsPost[] | null) || []));
  }, []);

  useEffect(() => {
    if (!api) return;
    const update = () => {
      setSelected(api.selectedScrollSnap());
      setSnapCount(api.scrollSnapList().length);
    };
    update();
    api.on('select', update);
    api.on('reInit', update);
    return () => { api.off('select', update); api.off('reInit', update); };
  }, [api]);

  // Com a janela escondida (Alt+Tab, outra aba) o navegador congela as
  // animações; ao voltar, recria o carrossel no card atual (reInit mantém o
  // card selecionado) para os cards não ficarem fora da área visível.
  useEffect(() => {
    if (!api) return;
    const resync = () => {
      if (!document.hidden) api.reInit();
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
    };
  }, [api]);

  useEffect(() => {
    if (!api || paused || snapCount < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Não avança enquanto a página está escondida
    const id = window.setInterval(() => { if (!document.hidden) api.scrollNext(); }, AUTOPLAY_MS);
    return () => window.clearInterval(id);
  }, [api, paused, snapCount]);

  if (posts.length === 0) return null;

  return (
    <section className="py-20 md:py-28 bg-muted/30" aria-labelledby="news-heading">
      <div className="container px-4 md:px-6">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-10">
          <div>
            <h2 id="news-heading" className="font-display text-3xl md:text-4xl font-bold mb-4">
              Notícias da <span className="gradient-text">SEMJU</span>
            </h2>
            <p className="text-muted-foreground text-lg max-w-xl">
              Acompanhe as ações da Secretaria Municipal de Juventude de Oriximiná.
            </p>
          </div>
          {SEMJU_INSTAGRAM && (
            <a href={SEMJU_INSTAGRAM} target="_blank" rel="noopener noreferrer">
              <Button variant="outline" className="gap-2">
                <Instagram className="h-4 w-4" />
                Seguir no Instagram
              </Button>
            </a>
          )}
        </div>

        <Carousel
          setApi={setApi}
          opts={{ align: 'start', loop: posts.length > 1 }}
          className="relative"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={() => setPaused(false)}
        >
          <CarouselContent className="-ml-4">
            {posts.map((post) => (
              <CarouselItem key={post.id} className="pl-4 basis-[85%] sm:basis-1/2 lg:basis-1/3 xl:basis-1/4">
                <a
                  href={post.instagram_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group block h-full overflow-hidden rounded-2xl border border-border/50 bg-card shadow-sm transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="relative aspect-square overflow-hidden bg-muted">
                    <img
                      src={post.image_url}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-5 space-y-3">
                    <time dateTime={post.published_at} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {new Date(post.published_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
                    </time>
                    <h3 className="font-display text-lg font-semibold leading-snug line-clamp-3">{post.title}</h3>
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                      Ver no Instagram <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                  </div>
                </a>
              </CarouselItem>
            ))}
          </CarouselContent>
          {snapCount > 1 && (
            <>
              <CarouselPrevious className="hidden md:flex left-3 top-[35%] bg-background/90 shadow-md" />
              <CarouselNext className="hidden md:flex right-3 top-[35%] bg-background/90 shadow-md" />
            </>
          )}
        </Carousel>

        {snapCount > 1 && (
          <div className="mt-6 flex justify-center gap-2">
            {Array.from({ length: snapCount }).map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Ir para a notícia ${i + 1}`}
                aria-current={i === selected}
                onClick={() => api?.scrollTo(i)}
                className={cn(
                  'h-2 rounded-full transition-all',
                  i === selected ? 'w-6 bg-primary' : 'w-2 bg-muted-foreground/30 hover:bg-muted-foreground/50'
                )}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

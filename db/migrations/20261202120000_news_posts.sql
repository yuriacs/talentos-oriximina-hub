-- ============================================
-- Notícias da SEMJU (postagens do Instagram)
-- O admin cola o link do post; a API lê o título
-- e a imagem e guarda a imagem em uploads/news/
-- (o link de imagem do Instagram expira).
-- O público só vê as notícias ativas.
-- ============================================

CREATE TABLE public.news_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instagram_url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  image_url TEXT NOT NULL,
  image_path TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE public.news_posts ENABLE ROW LEVEL SECURITY;

CREATE INDEX news_posts_active_published_idx
  ON public.news_posts (is_active, published_at DESC);

CREATE POLICY "Anyone can view active news" ON public.news_posts
  FOR SELECT USING (is_active OR public.is_admin());

CREATE POLICY "Admins manage news" ON public.news_posts
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

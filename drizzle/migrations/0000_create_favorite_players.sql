CREATE TABLE public.favorite_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  player_key text NOT NULL,
  latin_name text NOT NULL,
  display_name text NOT NULL,
  qid text,
  image text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT favorite_players_user_player_unique UNIQUE (user_id, player_key)
);

GRANT SELECT, INSERT, DELETE ON public.favorite_players TO authenticated;
GRANT ALL ON public.favorite_players TO service_role;

ALTER TABLE public.favorite_players ENABLE ROW LEVEL SECURITY;

CREATE INDEX favorite_players_user_created_idx
  ON public.favorite_players (user_id, created_at DESC);

CREATE POLICY "Users can read own favorite players"
  ON public.favorite_players FOR SELECT
  TO authenticated
  USING (user_id = (select auth.uid()));

CREATE POLICY "Users can add own favorite players"
  ON public.favorite_players FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "Users can remove own favorite players"
  ON public.favorite_players FOR DELETE
  TO authenticated
  USING (user_id = (select auth.uid()));
CREATE TABLE "need_embeddings" (
    "need_id" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "text_hash" TEXT NOT NULL,
    "vector" DOUBLE PRECISION[] NOT NULL,
    "indexed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "need_embeddings_pkey" PRIMARY KEY ("model", "need_id"),
    CONSTRAINT "need_embeddings_need_id_fkey" FOREIGN KEY ("need_id") REFERENCES "needs"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "need_embeddings_need_id_idx" ON "need_embeddings"("need_id");

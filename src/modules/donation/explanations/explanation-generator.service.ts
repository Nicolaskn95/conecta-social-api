import { Injectable } from '@nestjs/common';
import type { Tensor, TextGenerationPipeline } from '@huggingface/transformers';

const repository = 'onnx-community/Qwen2.5-0.5B-Instruct';
const revision = '22942cb7d7ba4cc81bb4673549ca4d4614469b5e';
export const explanationModel = `${repository}@${revision}/q4`;

@Injectable()
export class ExplanationGeneratorService {
  private model?: Promise<TextGenerationPipeline>;
  private running = false;

  async generate(
    context: { id: number; code: string; kind: string }[]
  ): Promise<unknown> {
    if (this.running) throw new Error('Modelo ocupado.');
    this.running = true;
    try {
      const generator = await this.getModel();
      const { LogitsProcessor, LogitsProcessorList } = await import(
        '@huggingface/transformers'
      );
      const labels = ['A', 'B'] as const;
      const tokens = labels.map((label) =>
        generator.tokenizer.encode(label, { add_special_tokens: false })
      );
      if (tokens.some((ids) => ids.length !== 1))
        throw new Error('O modelo não suporta uma escolha de token único.');
      const allowed = tokens.map((ids) => ids[0]);
      class AllowedChoice extends LogitsProcessor {
        _call(_input: bigint[][], logits: Tensor) {
          const scores = logits.data as Float32Array;
          const selected = allowed.map((id) => scores[id]);
          scores.fill(-Infinity);
          allowed.forEach((id, index) => {
            scores[id] = selected[index];
          });
          return logits;
        }
      }
      const processor = new LogitsProcessorList();
      processor.push(new AllowedChoice());

      const ids = context.map((item) => item.id);
      const choices = {
        A: { order: ids, style: 0 },
        B: { order: [ids[0], ...ids.slice(1).reverse()], style: 1 },
      };
      const options = {
        max_new_tokens: 1,
        do_sample: false,
        return_full_text: false,
        logits_processor: processor,
      };
      const result = await generator(
        [
          {
            role: 'system',
            content:
              'Escolha a forma mais útil de explicar uma sugestão de doação. Responda A ou B.',
          },
          {
            role: 'user',
            content:
              'A apresenta os fatos diretamente, com as conferências na ordem dada. ' +
              'B usa uma formulação descritiva e começa pelas últimas conferências. ' +
              'Prefira uma forma descritiva quando a associação foi feita por semelhança de descrição. ' +
              `Evidências e opções: ${JSON.stringify({ context, choices })}. Escolha:`,
          },
        ],
        options
      );
      const item = result[0];
      if (!item || Array.isArray(item)) return null;
      const generated = item.generated_text;
      const last = typeof generated === 'string' ? undefined : generated.at(-1);
      const answer = (
        typeof generated === 'string'
          ? generated
          : last?.role === 'assistant' && typeof last.content === 'string'
            ? last.content
            : ''
      )?.trim();
      return answer === 'A' || answer === 'B' ? choices[answer] : null;
    } finally {
      this.running = false;
    }
  }

  private getModel() {
    if (!this.model) {
      this.model = this.load().catch((error) => {
        this.model = undefined;
        throw error;
      });
    }
    return this.model;
  }

  private async load(): Promise<TextGenerationPipeline> {
    const { pipeline } = await import('@huggingface/transformers');
    return pipeline<'text-generation'>('text-generation', repository, {
      revision,
      dtype: 'q4',
      device: 'cpu',
      cache_dir: process.env.RECOMMENDATION_RAG_MODEL_CACHE,
      session_options: { intraOpNumThreads: 3, interOpNumThreads: 1 },
    });
  }
}

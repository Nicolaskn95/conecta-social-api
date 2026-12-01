import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'need_embeddings', versionKey: false })
export class NeedEmbeddingDoc {
  @Prop({ required: true }) need_id: string;
  @Prop({ required: true }) model: string;
  @Prop({ required: true }) text_hash: string;
  @Prop({ type: [Number], required: true }) vector: number[];
  @Prop({ type: Date, required: true }) indexed_at: Date;
}

export const NeedEmbeddingSchema =
  SchemaFactory.createForClass(NeedEmbeddingDoc);
NeedEmbeddingSchema.index({ model: 1, need_id: 1 }, { unique: true });

import * as E from "@bjornpagen/grizzle/edge";
import * as R from "@bjornpagen/grizzle/run";
export interface distanceSmall$Input {
    readonly query: R.VectorInput;
}
export interface distanceSmall$Row {
    readonly distance: number;
    readonly embedding: ReadonlyArray<number>;
    readonly id: string;
}
export interface distanceEmbeddings$Input {
    readonly query: R.VectorInput;
}
export interface distanceEmbeddings$Row {
    readonly distance: number;
    readonly embedding: ReadonlyArray<number>;
    readonly id: string;
}
export interface echoSmall$Input {
    readonly id: string;
    readonly probe: R.VectorInput;
}
export interface echoSmall$Row {
    readonly embedding: ReadonlyArray<number>;
    readonly id: string;
    readonly probe: ReadonlyArray<number>;
}
export interface getEmbedding$Input {
    readonly id: string;
}
export interface getEmbedding$Row {
    readonly embedding: ReadonlyArray<number>;
    readonly id: string;
}
export interface addEmbeddings$Input {
    readonly rows: ReadonlyArray<{
        readonly embedding: R.VectorInput;
        readonly id: string;
    }>;
}
export type addEmbeddings$Row = Readonly<Record<string, never>>;
export interface addSmall$Input {
    readonly rows: ReadonlyArray<{
        readonly embedding: R.VectorInput;
        readonly id: string;
    }>;
}
export type addSmall$Row = Readonly<Record<string, never>>;
export type loadEmbeddings$Params = Readonly<Record<string, never>>;
export interface loadEmbeddings$Document {
    readonly rows: ReadonlyArray<{
        readonly embedding: R.VectorInput;
        readonly id: string;
    }>;
}
export type loadSmall$Params = Readonly<Record<string, never>>;
export interface loadSmall$Document {
    readonly rows: ReadonlyArray<{
        readonly embedding: R.VectorInput;
        readonly id: string;
    }>;
}
export type app$reader$Claims = Readonly<Record<string, never>>;
export declare const distanceSmall: R.Read<distanceSmall$Input, ReadonlyArray<distanceSmall$Row>, "l__Vecs__app", "reader">;
export declare const distanceEmbeddings: R.Read<distanceEmbeddings$Input, ReadonlyArray<distanceEmbeddings$Row>, "l__Vecs__app", "reader">;
export declare const echoSmall: R.Read<echoSmall$Input, ReadonlyArray<echoSmall$Row>, "l__Vecs__app", "reader">;
export declare const getEmbedding: R.Read<getEmbedding$Input, ReadonlyArray<getEmbedding$Row>, "l__Vecs__app", "reader">;
export declare const addEmbeddings: R.Write<addEmbeddings$Input, addEmbeddings$Row, {
    readonly "key Vecs.StandardEmbedding": {
        readonly id: string;
    };
}, "l__Vecs__app", "reader">;
export declare const addSmall: R.Write<addSmall$Input, addSmall$Row, {
    readonly "key Vecs.SmallVec": {
        readonly id: string;
    };
}, "l__Vecs__app", "reader">;
export declare const loadEmbeddings: R.Load<loadEmbeddings$Params, loadEmbeddings$Document, never, {
    readonly "key Vecs.StandardEmbedding": {
        readonly id: string;
    };
}, "l__Vecs__app", "reader">;
export declare const loadSmall: R.Load<loadSmall$Params, loadSmall$Document, never, {
    readonly "key Vecs.SmallVec": {
        readonly id: string;
    };
}, "l__Vecs__app", "reader">;
export declare const app: R.Login<"l__Vecs__app", {
    readonly reader: R.Role<"l__Vecs__app", "reader", app$reader$Claims, false>;
}>;
export declare const appEndpoints: E.Endpoints<"l__Vecs__app", E.Query<"l__Vecs__app">, false>;

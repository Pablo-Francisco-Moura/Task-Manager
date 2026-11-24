import type { Dispatch, SetStateAction } from "react";

export type TypeStateSetter<T> = Dispatch<SetStateAction<T>>;

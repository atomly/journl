/** Everything an editor has to keep, as one value. Store it as JSON, in any column. */
export type EditorValue = {
  revision: number;
  state: string;
};

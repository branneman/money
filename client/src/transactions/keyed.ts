// State that belongs to one query of the table, such as the selection and how many rows are
// drawn. Under another query it starts again, and going back does not bring it back: the
// screen stores what this returns whenever it differs from what it holds.
export type Keyed<T> = { key: string; value: T };

export const forKey = <T>(state: Keyed<T>, key: string, fresh: T): Keyed<T> =>
  state.key === key ? state : { key, value: fresh };

// The lead of What recurs: what to set aside, in the states the list can be in.
import { recursCopy } from "../copy.ts";
import type { RecurList } from "./list.ts";
import { euros } from "./words.ts";
import styles from "./WhatRecurs.module.css";

export function Lead({ list }: { list: RecurList }) {
  const counting = list.saved.filter((line) => line.state === "counts").length;
  if (list.total === 0) {
    return (
      <p className={styles.lead}>
        {list.found.length === 0 ? recursCopy.leadNothingFound : recursCopy.leadNothingYet}
      </p>
    );
  }
  if (list.saved.length === 0)
    return <p className={styles.lead}>{recursCopy.leadNoneSaved(list.total)}</p>;
  if (counting === 0)
    return <p className={styles.lead}>{recursCopy.leadNoneCount(list.saved.length)}</p>;
  return (
    <>
      <p className={styles.lead}>
        {recursCopy.lead(euros(list.savedMonth), counting, list.total, euros(list.savedYear))}
      </p>
      <p className={styles.hint}>{recursCopy.leadSaved}</p>
    </>
  );
}

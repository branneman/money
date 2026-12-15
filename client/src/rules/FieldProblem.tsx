// A field's problem, under it, once Save has been tried (or the others field left): plain words
// with the signal dot, named by the field's aria-describedby so a screen reader hears it with
// the field.
import sheet from "../ui/Sheet.module.css";

export function FieldProblem({ id, text }: { id: string; text: string | undefined }) {
  return text === undefined ? null : (
    <p id={id} className={sheet.problem}>
      {text}
    </p>
  );
}

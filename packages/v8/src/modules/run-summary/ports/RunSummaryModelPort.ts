/** One structured completion for the end-of-run summary gate. */
export type RunSummaryModelPort = {
  complete: (input: {
    system: string;
    user: string;
  }) => Promise<string>;
};

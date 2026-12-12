-- Anotações das tarefas. Só cria a tabela nova: nenhuma coluna ou dado existente é alterado.
CREATE TABLE "task_notes" (
    "id" SERIAL NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "taskId" INTEGER NOT NULL,
    "authorId" UUID NOT NULL,
    CONSTRAINT "task_notes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "task_notes_taskId_createdAt_idx"
    ON "task_notes"("taskId", "createdAt");

ALTER TABLE "task_notes"
    ADD CONSTRAINT "task_notes_taskId_fkey"
    FOREIGN KEY ("taskId") REFERENCES "tasks"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "task_notes"
    ADD CONSTRAINT "task_notes_authorId_fkey"
    FOREIGN KEY ("authorId") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

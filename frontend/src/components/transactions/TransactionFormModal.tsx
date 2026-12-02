"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  TRANSACTION_CATEGORIES,
  createTransactionSchema,
  type CreateTransactionInput,
  type TransactionRecord,
} from "@fintrack/shared-contracts";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { Button, Input, Select } from "@/components/ui/primitives";
import { ApiClientError } from "@/lib/api-client";

interface TransactionFormModalProps {
  open: boolean;
  editingTransaction: TransactionRecord | null;
  onClose: () => void;
  onSave: (values: CreateTransactionInput, transactionId?: string) => Promise<void>;
}

function toInputDate(isoString?: string): string {
  if (!isoString) {
    return new Date().toISOString().slice(0, 10);
  }
  return isoString.slice(0, 10);
}

interface TransactionFormFieldsProps {
  editingTransaction: TransactionRecord | null;
  onClose: () => void;
  onSave: (values: CreateTransactionInput, transactionId?: string) => Promise<void>;
}

function TransactionFormFields({
  editingTransaction,
  onClose,
  onSave,
}: TransactionFormFieldsProps) {
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateTransactionInput>({
    resolver: zodResolver(createTransactionSchema),
    mode: "onBlur",
    reValidateMode: "onChange",
    defaultValues: editingTransaction
      ? {
          amount: editingTransaction.amount,
          type: editingTransaction.type,
          category: editingTransaction.category,
          date: toInputDate(editingTransaction.date),
          note: editingTransaction.note ?? "",
        }
      : {
          amount: undefined as unknown as number,
          type: "expense",
          category: "Food & Dining",
          date: toInputDate(),
          note: "",
        },
  });

  async function onSubmit(formValues: CreateTransactionInput) {
    setServerError(null);
    try {
      const transactionPayload: CreateTransactionInput = {
        ...formValues,
        date: new Date(`${formValues.date.slice(0, 10)}T10:00:00.000Z`).toISOString(),
        note: formValues.note?.trim() ? formValues.note.trim() : undefined,
      };
      await onSave(transactionPayload, editingTransaction?.id);
      onClose();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setServerError(error.message);
      } else {
        setServerError("Failed to save transaction. Please try again.");
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {serverError && (
          <div
            role="alert"
            aria-live="polite"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {serverError}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-800">Transaction Type</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#cfd5e3] px-3.5 py-2.5 text-sm font-medium text-[#0f1b36] transition-colors has-[:checked]:border-[#1d315f] has-[:checked]:bg-[#eff1f5]">
              <input
                type="radio"
                value="expense"
                className="accent-[#1d315f]"
                {...register("type")}
              />
              Expense
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#cfd5e3] px-3.5 py-2.5 text-sm font-medium text-[#0f1b36] transition-colors has-[:checked]:border-[#1d315f] has-[:checked]:bg-[#eff1f5]">
              <input
                type="radio"
                value="income"
                className="accent-[#1d315f]"
                {...register("type")}
              />
              Income
            </label>
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label htmlFor="tx-amount" className="block text-sm font-medium text-slate-800">
            Amount (INR) <span aria-hidden="true">*</span>
          </label>
          <Input
            id="tx-amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min={0.01}
            placeholder="e.g. 2500"
            autoFocus
            aria-invalid={Boolean(errors.amount)}
            aria-describedby={errors.amount ? "tx-amount-error" : undefined}
            required
            {...register("amount", { valueAsNumber: true })}
          />
          {errors.amount && (
            <p id="tx-amount-error" className="text-xs font-medium text-red-600">
              {errors.amount.message}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="tx-category" className="block text-sm font-medium text-slate-800">
              Category <span aria-hidden="true">*</span>
            </label>
            <Select
              id="tx-category"
              aria-invalid={Boolean(errors.category)}
              aria-describedby={errors.category ? "tx-category-error" : undefined}
              {...register("category")}
            >
              {TRANSACTION_CATEGORIES.map((categoryName) => (
                <option key={categoryName} value={categoryName}>
                  {categoryName}
                </option>
              ))}
            </Select>
            {errors.category && (
              <p id="tx-category-error" className="text-xs font-medium text-red-600">
                {errors.category.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tx-date" className="block text-sm font-medium text-slate-800">
              Date <span aria-hidden="true">*</span>
            </label>
            <Input
              id="tx-date"
              type="date"
              aria-invalid={Boolean(errors.date)}
              aria-describedby={errors.date ? "tx-date-error" : undefined}
              required
              {...register("date")}
            />
            {errors.date && (
              <p id="tx-date-error" className="text-xs font-medium text-red-600">
                {errors.date.message}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tx-note" className="block text-sm font-medium text-slate-800">
            Note (optional)
          </label>
          <Input
            id="tx-note"
            type="text"
            placeholder="e.g. Monthly groceries or freelance invoice"
            maxLength={500}
            aria-invalid={Boolean(errors.note)}
            {...register("note")}
          />
          {errors.note && (
            <p className="text-xs font-medium text-red-600">{errors.note.message}</p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? "Saving..."
              : editingTransaction
                ? "Save changes"
                : "Add transaction"}
          </Button>
        </div>
      </form>
  );
}

export function TransactionFormModal({
  open,
  editingTransaction,
  onClose,
  onSave,
}: TransactionFormModalProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="transaction-modal-title"
      title={editingTransaction ? "Edit Transaction" : "Add Transaction"}
    >
      {open ? (
        <TransactionFormFields
          key={editingTransaction?.id ?? "create"}
          editingTransaction={editingTransaction}
          onClose={onClose}
          onSave={onSave}
        />
      ) : null}
    </ModalDialog>
  );
}

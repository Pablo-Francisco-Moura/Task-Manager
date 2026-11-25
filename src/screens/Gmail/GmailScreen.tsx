"use client";

import {
  Box,
  Chip,
  Alert,
  Stack,
  Button,
  Dialog,
  Checkbox,
  MenuItem,
  Radio,
  RadioGroup,
  TextField,
  Typography,
  DialogTitle,
  DialogActions,
  DialogContent,
  CircularProgress,
  FormControlLabel,
} from "@mui/material";
import AddOutlinedIcon from "@mui/icons-material/AddOutlined";
import SyncOutlinedIcon from "@mui/icons-material/SyncOutlined";
import { api } from "@/lib/axios";
import { useState } from "react";
import {
  GMAIL_CATEGORY_PRESETS,
  GMAIL_CUSTOM_CATEGORY_ID,
  GMAIL_MESSAGE_WEB_URL,
} from "@/constants/gmail";
import { QUERY_KEYS } from "@/constants/queryKeys";
import { useTranslation } from "react-i18next";
import { useProjectStore } from "@/store/projectStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  TypeGmailMessage,
  TypeGmailStatusResponse,
  TypeGmailProjectsResponse,
  TypeGmailRulesResponse,
  TypeGmailMessagesResponse,
} from "@/types";

export function GmailScreen() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const activeWorkspaceId = useProjectStore((state) => state.activeWorkspaceId);
  const workspaceRole = useProjectStore((state) => state.workspaceRole);
  const showFeedback = useFeedbackStore((state) => state.showFeedback);
  const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<TypeGmailMessage | null>(
    null,
  );
  const [ruleCategoryId, setRuleCategoryId] = useState(
    GMAIL_CATEGORY_PRESETS[0].id,
  );
  const [ruleName, setRuleName] = useState("");
  const [ruleProjectId, setRuleProjectId] = useState("");
  const [createProject, setCreateProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [ruleKeywords, setRuleKeywords] = useState("");
  const [ruleEnabled, setRuleEnabled] = useState(false);
  const [reviewProjectId, setReviewProjectId] = useState("");
  const [reviewName, setReviewName] = useState("");

  const queryKey = [QUERY_KEYS.GMAIL, activeWorkspaceId];

  const statusQuery = useQuery({
    queryKey: [...queryKey, "status"],
    enabled: Boolean(activeWorkspaceId),
    queryFn: async () => {
      const response = await api.get<TypeGmailStatusResponse>(
        `/integrations/gmail?workspaceId=${activeWorkspaceId}`,
      );
      return response.data;
    },
  });

  const projectsQuery = useQuery({
    queryKey: [...queryKey, "projects"],
    enabled: Boolean(activeWorkspaceId),
    queryFn: async () => {
      const response = await api.get<TypeGmailProjectsResponse>(
        `/session/workspace/${activeWorkspaceId}/members`,
      );
      return response.data.projects;
    },
  });

  const integrationId = statusQuery.data?.integration?.id;
  const selectedCategory = GMAIL_CATEGORY_PRESETS.find(
    ({ id }) => id === ruleCategoryId,
  );
  const categoryName = selectedCategory
    ? t(selectedCategory.translationKey)
    : ruleName.trim();

  const rulesQuery = useQuery({
    queryKey: [...queryKey, "rules"],
    enabled: Boolean(activeWorkspaceId && integrationId),
    queryFn: async () => {
      const response = await api.get<TypeGmailRulesResponse>(
        `/integrations/gmail/${integrationId}/rules?workspaceId=${activeWorkspaceId}`,
      );
      return response.data.rules;
    },
  });

  const messagesQuery = useQuery({
    queryKey: [...queryKey, "messages"],
    enabled: Boolean(activeWorkspaceId && integrationId),
    queryFn: async () => {
      const response = await api.get<TypeGmailMessagesResponse>(
        `/integrations/gmail/${integrationId}/messages?workspaceId=${activeWorkspaceId}&status=needs_review`,
      );
      return response.data.messages;
    },
  });

  const invalidateGmail = async () => {
    await queryClient.invalidateQueries({ queryKey });
  };

  const syncMutation = useMutation({
    mutationFn: async () => {
      if (!activeWorkspaceId || !integrationId) return;
      await api.post(`/integrations/gmail/${integrationId}/sync`, {
        workspaceId: activeWorkspaceId,
      });
    },
    onSuccess: async () => {
      await invalidateGmail();
      showFeedback(t("gmail.syncRequested"));
    },
    onError: async () => {
      await invalidateGmail();
      showFeedback(t("gmail.syncError"));
    },
  });

  const reconciliationMutation = useMutation({
    mutationFn: async () => {
      if (!activeWorkspaceId || !integrationId) return;
      await api.post(`/integrations/gmail/${integrationId}/sync`, {
        workspaceId: activeWorkspaceId,
        reconcile: true,
      });
    },
    onSuccess: async () => {
      await invalidateGmail();
      showFeedback(t("gmail.reconciliationComplete"));
    },
    onError: async () => {
      await invalidateGmail();
      showFeedback(t("gmail.reconciliationError"));
    },
  });

  const ruleMutation = useMutation({
    mutationFn: async () => {
      if (
        !activeWorkspaceId ||
        !integrationId ||
        (createProject ? !newProjectName.trim() : !ruleProjectId) ||
        !categoryName
      ) {
        return;
      }
      await api.post(`/integrations/gmail/${integrationId}/rules`, {
        workspaceId: activeWorkspaceId,
        ...(createProject
          ? { projectName: newProjectName.trim() }
          : { projectId: Number(ruleProjectId) }),
        categoryName,
        keywords: ruleKeywords
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        senderAddresses: [],
        senderDomains: [],
        enabled: ruleEnabled,
        includeInbox: true,
        includeSpam: true,
      });
    },
    onSuccess: async () => {
      setRuleDialogOpen(false);
      setRuleCategoryId(GMAIL_CATEGORY_PRESETS[0].id);
      setRuleName("");
      setRuleProjectId("");
      setCreateProject(false);
      setNewProjectName("");
      setRuleKeywords("");
      await invalidateGmail();
      await queryClient.invalidateQueries({
        queryKey: [QUERY_KEYS.MEMBERS, activeWorkspaceId],
      });
      showFeedback(t("gmail.ruleSaved"));
    },
    onError: () => showFeedback(t("gmail.ruleSaveError")),
  });

  const reviewMutation = useMutation({
    mutationFn: async (action: "confirm" | "discard") => {
      if (!activeWorkspaceId || !reviewMessage) return;
      await api.post(
        `/integrations/gmail/messages/${reviewMessage.id}/review`,
        {
          workspaceId: activeWorkspaceId,
          action,
          projectId: reviewProjectId ? Number(reviewProjectId) : undefined,
          taskId: reviewMessage.suggestedTask?.id,
          name: reviewName || undefined,
        },
      );
    },
    onSuccess: async () => {
      setReviewMessage(null);
      setReviewProjectId("");
      setReviewName("");
      await invalidateGmail();
      showFeedback(t("gmail.reviewSaved"));
    },
    onError: () => showFeedback(t("gmail.reviewError")),
  });

  const openReview = (message: TypeGmailMessage) => {
    setReviewMessage(message);
    setReviewProjectId(
      String(
        message.projectId ??
          message.project?.id ??
          projectsQuery.data?.[0]?.id ??
          "",
      ),
    );
    setReviewName(message.subject ?? "");
  };

  const openRuleDialog = () => {
    const firstCategory = GMAIL_CATEGORY_PRESETS[0];
    const firstProject = projectsQuery.data?.[0];
    setRuleCategoryId(firstCategory.id);
    setRuleName("");
    setRuleProjectId(firstProject ? String(firstProject.id) : "");
    setCreateProject(!firstProject);
    setNewProjectName(t(firstCategory.translationKey));
    setRuleKeywords(firstCategory.defaultKeywords.join(", "));
    setRuleEnabled(false);
    setRuleDialogOpen(true);
  };

  if (workspaceRole !== "owner") {
    return (
      <section className="screen-content">
        <Alert severity="info">{t("gmail.ownerOnly")}</Alert>
      </section>
    );
  }

  const isLoading =
    statusQuery.isLoading ||
    projectsQuery.isLoading ||
    (Boolean(integrationId) &&
      (rulesQuery.isLoading || messagesQuery.isLoading));

  return (
    <section className="screen-content">
      <div className="screen-heading">
        <Typography variant="h6" component="h2">
          {t("gmail.title")}
        </Typography>
        {integrationId ? (
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              startIcon={<AddOutlinedIcon />}
              onClick={openRuleDialog}
            >
              {t("gmail.addRule")}
            </Button>
            <Button
              variant="contained"
              startIcon={<SyncOutlinedIcon />}
              disabled={
                syncMutation.isPending ||
                statusQuery.data?.integration?.status !== "active"
              }
              onClick={() => syncMutation.mutate()}
            >
              {syncMutation.isPending ? t("common.saving") : t("gmail.sync")}
            </Button>
          </Stack>
        ) : null}
      </div>

      {statusQuery.isError ? (
        <Alert severity="error">{t("gmail.loadError")}</Alert>
      ) : isLoading ? (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ py: 3 }}>
          <CircularProgress size={20} />
          <Typography variant="body2">{t("gmail.loading")}</Typography>
        </Stack>
      ) : (
        <Stack spacing={2}>
          {!statusQuery.data?.integration ? (
            <Alert severity="warning">{t("gmail.notConnected")}</Alert>
          ) : (
            <Box
              sx={{
                p: 2,
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
              }}
            >
              <Typography variant="subtitle2" fontWeight={700}>
                {statusQuery.data.integration.emailAddress}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("gmail.status")}: {statusQuery.data.integration.status}
              </Typography>
              {statusQuery.data.integration.lastSyncSucceededAt ? (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  display="block"
                >
                  {t("gmail.lastSync")}:{" "}
                  {new Intl.DateTimeFormat(i18n.language, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(
                    new Date(statusQuery.data.integration.lastSyncSucceededAt),
                  )}
                </Typography>
              ) : null}
            </Box>
          )}
          {statusQuery.data?.integration?.status ===
          "reconciliation_required" ? (
            <Alert
              severity="warning"
              action={
                <Button
                  color="inherit"
                  size="small"
                  disabled={reconciliationMutation.isPending}
                  onClick={() => reconciliationMutation.mutate()}
                >
                  {reconciliationMutation.isPending
                    ? t("common.saving")
                    : t("gmail.reconcile")}
                </Button>
              }
            >
              {t("gmail.reconciliationRequired")}
            </Alert>
          ) : null}

          {integrationId ? (
            <>
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  {t("gmail.rules")}
                </Typography>
                <Stack spacing={1} sx={{ mt: 1 }}>
                  {(rulesQuery.data ?? []).map((rule) => (
                    <Box
                      key={rule.id}
                      sx={{
                        p: 1.5,
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 1,
                      }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="body2" fontWeight={700}>
                          {rule.categoryName}
                        </Typography>
                        <Chip
                          size="small"
                          label={
                            rule.enabled
                              ? t("gmail.enabled")
                              : t("gmail.disabled")
                          }
                          color={rule.enabled ? "success" : "default"}
                        />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {rule.project.name}
                      </Typography>
                    </Box>
                  ))}
                  {!rulesQuery.data?.length ? (
                    <Typography variant="body2" color="text.secondary">
                      {t("gmail.noRules")}
                    </Typography>
                  ) : null}
                </Stack>
              </Box>

              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  {t("gmail.reviewQueue")}
                </Typography>
                <Stack spacing={1} sx={{ mt: 1 }}>
                  {(messagesQuery.data ?? []).map((message) => (
                    <Box
                      key={message.id}
                      sx={{
                        p: 1.5,
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 1,
                      }}
                    >
                      <Typography variant="subtitle2">
                        {message.subject || t("gmail.noSubject")}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {message.fromEmail || t("gmail.unknownSender")}
                      </Typography>
                      {message.internalDate ? (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          display="block"
                        >
                          {new Intl.DateTimeFormat(i18n.language, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(message.internalDate))}
                        </Typography>
                      ) : null}
                      <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                        <Button
                          size="small"
                          component="a"
                          href={`${GMAIL_MESSAGE_WEB_URL}${encodeURIComponent(message.gmailMessageId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("gmail.openInGmail")}
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          onClick={() => openReview(message)}
                        >
                          {t("gmail.review")}
                        </Button>
                      </Stack>
                    </Box>
                  ))}
                  {!messagesQuery.data?.length ? (
                    <Typography variant="body2" color="text.secondary">
                      {t("gmail.noMessages")}
                    </Typography>
                  ) : null}
                </Stack>
              </Box>
            </>
          ) : null}
        </Stack>
      )}

      <Dialog
        open={ruleDialogOpen}
        onClose={() => setRuleDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{t("gmail.addRule")}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              select
              label={t("gmail.categoryPreset")}
              value={ruleCategoryId}
              onChange={(event) => {
                const nextCategoryId = event.target.value;
                const preset = GMAIL_CATEGORY_PRESETS.find(
                  ({ id }) => id === nextCategoryId,
                );
                setRuleCategoryId(nextCategoryId);
                setRuleKeywords(preset?.defaultKeywords.join(", ") ?? "");
                if (!preset) setRuleName("");
                setNewProjectName(preset ? t(preset.translationKey) : "");
              }}
              fullWidth
            >
              {GMAIL_CATEGORY_PRESETS.map((category) => (
                <MenuItem key={category.id} value={category.id}>
                  {t(category.translationKey)}
                </MenuItem>
              ))}
              <MenuItem value={GMAIL_CUSTOM_CATEGORY_ID}>
                {t("gmail.customCategory")}
              </MenuItem>
            </TextField>
            {ruleCategoryId === GMAIL_CUSTOM_CATEGORY_ID ? (
              <TextField
                label={t("gmail.category")}
                value={ruleName}
                onChange={(event) => setRuleName(event.target.value)}
                fullWidth
              />
            ) : null}
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                {t("gmail.projectChoice")}
              </Typography>
              <RadioGroup
                value={createProject ? "new" : "existing"}
                onChange={(event) => {
                  const shouldCreate = event.target.value === "new";
                  setCreateProject(shouldCreate);
                  if (shouldCreate && !newProjectName.trim()) {
                    setNewProjectName(categoryName);
                  }
                }}
              >
                <FormControlLabel
                  value="existing"
                  control={<Radio />}
                  label={t("gmail.useExistingProject")}
                  disabled={!projectsQuery.data?.length}
                />
                <FormControlLabel
                  value="new"
                  control={<Radio />}
                  label={t("gmail.createProject")}
                />
              </RadioGroup>
            </Box>
            {createProject ? (
              <TextField
                label={t("gmail.newProjectName")}
                value={newProjectName}
                onChange={(event) => setNewProjectName(event.target.value)}
                fullWidth
              />
            ) : (
              <TextField
                select
                label={t("gmail.project")}
                value={ruleProjectId}
                onChange={(event) => setRuleProjectId(event.target.value)}
                fullWidth
              >
                {(projectsQuery.data ?? []).map((project) => (
                  <MenuItem key={project.id} value={project.id}>
                    {project.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              label={t("gmail.keywords")}
              value={ruleKeywords}
              onChange={(event) => setRuleKeywords(event.target.value)}
              placeholder={t("gmail.keywordsPlaceholder")}
              fullWidth
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={ruleEnabled}
                  onChange={(event) => setRuleEnabled(event.target.checked)}
                />
              }
              label={t("gmail.activateRule")}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRuleDialogOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="contained"
            disabled={
              !categoryName ||
              (createProject
                ? !newProjectName.trim()
                : !ruleProjectId) ||
              ruleMutation.isPending
            }
            onClick={() => ruleMutation.mutate()}
          >
            {t("common.save")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={reviewMessage !== null}
        onClose={() => setReviewMessage(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{t("gmail.reviewTitle")}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="subtitle2">
              {reviewMessage?.subject || t("gmail.noSubject")}
            </Typography>
            {reviewMessage?.suggestedTask ? (
              <Alert severity="info">
                {t("gmail.linkedTask", {
                  task: reviewMessage.suggestedTask.name,
                })}
              </Alert>
            ) : null}
            <TextField
              select
              label={t("gmail.project")}
              value={reviewProjectId}
              onChange={(event) => setReviewProjectId(event.target.value)}
              disabled={Boolean(reviewMessage?.suggestedTask)}
              fullWidth
            >
              {(projectsQuery.data ?? []).map((project) => (
                <MenuItem key={project.id} value={project.id}>
                  {project.name}
                </MenuItem>
              ))}
            </TextField>
            {reviewMessage?.suggestedTask ? null : (
              <TextField
                label={t("gmail.taskName")}
                value={reviewName}
                onChange={(event) => setReviewName(event.target.value)}
                fullWidth
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            color="inherit"
            disabled={reviewMutation.isPending}
            onClick={() => reviewMutation.mutate("discard")}
          >
            {t("gmail.discard")}
          </Button>
          <Button
            variant="contained"
            disabled={!reviewProjectId || reviewMutation.isPending}
            onClick={() => reviewMutation.mutate("confirm")}
          >
            {t("gmail.confirm")}
          </Button>
        </DialogActions>
      </Dialog>
    </section>
  );
}

{{- define "fleetos-service.name" -}}
{{- default .Release.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "fleetos-service.labels" -}}
app.kubernetes.io/name: {{ include "fleetos-service.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}

{{- define "fleetos-service.selectorLabels" -}}
app.kubernetes.io/name: {{ include "fleetos-service.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "fleetos-service.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "fleetos-service.name" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{/* Digest wins over tag; "latest" and empty are rejected. */}}
{{- define "fleetos-service.image" -}}
{{- $repo := required "image.repository is required" .Values.image.repository -}}
{{- if .Values.image.digest -}}
{{- printf "%s@%s" $repo .Values.image.digest -}}
{{- else -}}
{{- $tag := required "set image.digest or image.tag" .Values.image.tag | toString -}}
{{- if eq $tag "latest" -}}{{- fail "image.tag must not be latest" -}}{{- end -}}
{{- printf "%s:%s" $repo $tag -}}
{{- end -}}
{{- end -}}

variable "region" {
  description = "DigitalOcean region slug for the VPC and the cluster."
  type        = string
  default     = "sgp1"
}

variable "cluster_name" {
  description = "Name of the single DOKS cluster shared by dev, staging and prod."
  type        = string
  default     = "fleetos"
}

variable "vpc_ip_range" {
  description = "Private CIDR range for the VPC."
  type        = string
  default     = "10.20.0.0/20"
}

variable "kubernetes_version_prefix" {
  description = "Minor version prefix of DOKS to use (for example 1.33.). The latest patch matching it is picked."
  type        = string
  default     = "1.33."
}

variable "node_size" {
  description = "Droplet size slug for all nodes (2 vCPU / 4 GB basic)."
  type        = string
  default     = "s-2vcpu-4gb"
}

variable "shared_pool_min_nodes" {
  description = "Autoscaler floor of the shared pool: 2 from Sprint 3, 3 from Sprint 10."
  type        = number
  default     = 2
}

variable "shared_pool_max_nodes" {
  description = "Autoscaler ceiling of the shared pool, which caps the monthly cost."
  type        = number
  default     = 4
}

variable "enable_prod_pool" {
  description = "Create the tainted prod node pool. Off until Sprint 12."
  type        = bool
  default     = false
}

variable "prod_pool_nodes" {
  description = "Number of nodes in the prod pool when enabled."
  type        = number
  default     = 1
}

variable "tags" {
  description = "Tags applied to the cluster and its pools."
  type        = list(string)
  default     = ["fleetos"]
}

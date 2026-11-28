data "digitalocean_kubernetes_versions" "this" {
  version_prefix = var.kubernetes_version_prefix
}

resource "digitalocean_vpc" "this" {
  name     = "${var.cluster_name}-${var.region}"
  region   = var.region
  ip_range = var.vpc_ip_range
}

resource "digitalocean_kubernetes_cluster" "this" {
  name          = var.cluster_name
  region        = var.region
  version       = data.digitalocean_kubernetes_versions.this.latest_version
  vpc_uuid      = digitalocean_vpc.this.id
  auto_upgrade  = false
  surge_upgrade = true
  ha            = false # free control plane; HA (+$40/month) is decided in Sprint 12
  tags          = var.tags

  node_pool {
    name       = "shared"
    size       = var.node_size
    auto_scale = true
    min_nodes  = var.shared_pool_min_nodes
    max_nodes  = var.shared_pool_max_nodes
    labels     = { pool = "shared" }
  }

  lifecycle {
    # Upgrades are done deliberately, not by a plan.
    ignore_changes = [version]
  }
}

# Only prod pods tolerate this taint, so dev and staging load cannot starve prod.
resource "digitalocean_kubernetes_node_pool" "prod" {
  count = var.enable_prod_pool ? 1 : 0

  cluster_id = digitalocean_kubernetes_cluster.this.id
  name       = "prod"
  size       = var.node_size
  node_count = var.prod_pool_nodes
  tags       = var.tags
  labels     = { pool = "prod" }

  taint {
    key    = "pool"
    value  = "prod"
    effect = "NoSchedule"
  }
}

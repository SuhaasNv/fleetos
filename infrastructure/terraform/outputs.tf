output "cluster_id" {
  description = "ID of the DOKS cluster."
  value       = digitalocean_kubernetes_cluster.this.id
}

output "cluster_name" {
  description = "Name of the DOKS cluster, for `doctl kubernetes cluster kubeconfig save`."
  value       = digitalocean_kubernetes_cluster.this.name
}

output "cluster_endpoint" {
  description = "API server endpoint of the cluster."
  value       = digitalocean_kubernetes_cluster.this.endpoint
}

output "vpc_id" {
  description = "ID of the VPC."
  value       = digitalocean_vpc.this.id
}

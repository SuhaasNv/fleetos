terraform {
  required_version = ">= 1.13.0, < 2.0.0"

  required_providers {
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "~> 2.109"
    }
  }

  # State lives in a DigitalOcean Spaces bucket (S3-compatible). Bucket, key,
  # region and endpoint are supplied at init time, see README.md.
  backend "s3" {
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
    use_path_style              = true
  }
}

# The token is read from the DIGITALOCEAN_TOKEN environment variable.
provider "digitalocean" {}

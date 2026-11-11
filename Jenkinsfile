
pipeline {
    agent any

    options {
        skipDefaultCheckout(true)
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    parameters {
        booleanParam(
            name: 'BUILD_AND_PUSH',
            defaultValue: false,
            description: 'Build and push the Docker image to Harbor'
        )
        booleanParam(
            name: 'DEPLOY_TO_PRODUCTION',
            defaultValue: false,
            description: 'Update the live Kubernetes deployment'
        )
    }

    environment {
        HARBOR_REGISTRY = '10.212.201.154'
        HARBOR_PROJECT = 'pmjvk'
        IMAGE_NAME = 'pms-backend'

        HARBOR_CREDENTIALS = 'harbor-prod-push'
        KUBECONFIG_CREDENTIALS = 'kubeconfig-prod'

        K8S_NAMESPACE = 'pmjvk-prod'
        K8S_DEPLOYMENT = 'pms-backend'
        K8S_CONTAINER = 'pms-backend'
    }

    stages {
        stage('Validate Parameters') {
            steps {
                script {
                    if (params.DEPLOY_TO_PRODUCTION &&
                        !params.BUILD_AND_PUSH) {
                        error(
                            'Production deployment requires BUILD_AND_PUSH=true.'
                        )
                    }
                }
            }
        }

        stage('Checkout') {
            steps {
                checkout scm

                script {
                    env.GIT_SHA = sh(
                        script: 'git rev-parse --short=12 HEAD',
                        returnStdout: true
                    ).trim()

                    env.IMAGE_TAG = "${env.BUILD_NUMBER}-${env.GIT_SHA}"
                    env.FULL_IMAGE =
                        "${env.HARBOR_REGISTRY}/${env.HARBOR_PROJECT}/${env.IMAGE_NAME}:${env.IMAGE_TAG}"
                }

                echo "Commit: ${env.GIT_SHA}"
                echo "Image: ${env.FULL_IMAGE}"
            }
        }

        stage('Inspect Build Files') {
            steps {
                sh '''
                    set -eu

                    echo "=== Repository files ==="
                    ls -la

                    echo "=== Dockerfiles ==="
                    find . -type f \
                      \\( -iname 'Dockerfile' -o -iname 'Dockerfile.*' \\) \
                      -not -path './.git/*' \
                      -not -path './.venv/*' \
                      -not -path './node_modules/*'
                '''
            }
        }

        stage('Build and Push') {
            when {
                expression {
                    params.BUILD_AND_PUSH
                }
            }

            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: env.HARBOR_CREDENTIALS,
                        usernameVariable: 'HARBOR_USER',
                        passwordVariable: 'HARBOR_PASSWORD'
                    )
                ]) {
                    sh '''
                        set -eu
                        set +x

                        DOCKER_CONFIG="$(mktemp -d)"
                        export DOCKER_CONFIG

                        cleanup() {
                            docker logout "$HARBOR_REGISTRY" \
                                >/dev/null 2>&1 || true
                            rm -rf "$DOCKER_CONFIG"
                        }

                        trap cleanup EXIT

                        echo "Logging in to Harbor..."

                        printf '%s' "$HARBOR_PASSWORD" |
                        docker login "$HARBOR_REGISTRY" \
                            --username "$HARBOR_USER" \
                            --password-stdin

                        echo "Building image: $FULL_IMAGE"

                        docker build --no-cache \
                            --build-arg HTTP_PROXY=http://192.0.2.12:8080 \
                            --build-arg HTTPS_PROXY=http://192.0.2.12:8080 \
                            --build-arg http_proxy=http://192.0.2.12:8080 \
                            --build-arg https_proxy=http://192.0.2.12:8080 \
                            --build-arg NO_PROXY=localhost,127.0.0.1,10.212.201.154,10.212.201.6 \
                            --build-arg no_proxy=localhost,127.0.0.1,10.212.201.154,10.212.201.6 \
                            --tag "$FULL_IMAGE" .

                        echo "Pushing image to Harbor..."
                        docker push "$FULL_IMAGE"

                        echo "Image pushed successfully."
                    '''
                }
            }
        }

        stage('Deploy to Kubernetes') {
            when {
                expression {
                    params.DEPLOY_TO_PRODUCTION
                }
            }

            steps {
                withCredentials([
                    file(
                        credentialsId: env.KUBECONFIG_CREDENTIALS,
                        variable: 'KUBECONFIG'
                    )
                ]) {
                    sh '''
                        set -eu

                        echo "Checking Kubernetes context..."
                        kubectl config current-context

                        echo "Checking production deployment..."
                        kubectl get deployment "$K8S_DEPLOYMENT" \
                            -n "$K8S_NAMESPACE"

                        echo "Checking deployment permission..."
                        kubectl auth can-i patch deployments \
                            -n "$K8S_NAMESPACE" | grep -qx yes

                        echo "Checking container name..."
                        CONTAINER_NAMES=$(kubectl get deployment \
                            "$K8S_DEPLOYMENT" \
                            -n "$K8S_NAMESPACE" \
                            -o jsonpath='{.spec.template.spec.containers[*].name}')

                        case " $CONTAINER_NAMES " in
                            *" $K8S_CONTAINER "*) ;;
                            *)
                                echo "ERROR: Container $K8S_CONTAINER not found."
                                exit 1
                                ;;
                        esac

                        echo "Deploying image: $FULL_IMAGE"

                        kubectl set image \
                            "deployment/$K8S_DEPLOYMENT" \
                            "$K8S_CONTAINER=$FULL_IMAGE" \
                            -n "$K8S_NAMESPACE"

                        echo "Waiting for rollout..."

                        if ! kubectl rollout status \
                            "deployment/$K8S_DEPLOYMENT" \
                            -n "$K8S_NAMESPACE" \
                            --timeout=180s; then

                            echo "Rollout failed. Attempting rollback..."

                            kubectl rollout undo \
                                "deployment/$K8S_DEPLOYMENT" \
                                -n "$K8S_NAMESPACE"

                            kubectl rollout status \
                                "deployment/$K8S_DEPLOYMENT" \
                                -n "$K8S_NAMESPACE" \
                                --timeout=180s

                            echo "Previous revision restored."
                            exit 1
                        fi

                        echo "Deployment successful."

                        kubectl get deployment "$K8S_DEPLOYMENT" \
                            -n "$K8S_NAMESPACE" -o wide

                        kubectl get pods \
                            -n "$K8S_NAMESPACE" \
                            -l app=pms-backend
                    '''
                }
            }
        }
    }

    post {
        success {
            echo 'Pipeline completed successfully.'
        }

        failure {
            echo 'Pipeline failed. Review Console Output.'
        }

        always {
            echo "Build: ${env.BUILD_NUMBER}"
        }
    }
}


pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 30, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    parameters {
        booleanParam(
            name: 'DEPLOY_TO_UAT',
            defaultValue: false,
            description: 'Deploy the successfully pushed image to PMJVK UAT'
        )
    }

    environment {
        REGISTRY       = '10.212.201.6'
        IMAGE_REPO     = '10.212.201.6/pmjvk/pms-backend'
        K8S_NAMESPACE  = 'pmjvk-uat'
        DEPLOYMENT     = 'pms-backend'
        CONTAINER_NAME = 'pms-backend'
        HARBOR_CREDENTIALS = 'harbor-qa-push'
        KUBECONFIG_CREDENTIALS = 'kubeconfig-qa'
    }

    stages {

        stage('Checkout') {
            steps {
                checkout scm

                script {
                    env.GIT_SHA = sh(
                        script: 'git rev-parse --short=12 HEAD',
                        returnStdout: true
                    ).trim()

                    env.IMAGE_TAG = "${BUILD_NUMBER}-${env.GIT_SHA}"
                    env.FULL_IMAGE = "${IMAGE_REPO}:${IMAGE_TAG}"

                    echo "Git commit: ${env.GIT_SHA}"
                    echo "Image: ${env.FULL_IMAGE}"
                }
            }
        }

        stage('Validate Source') {
            steps {
                sh '''
                    set -e

                    test -f Dockerfile
                    test -f package.json
                    test -f package-lock.json

                    echo "Source validation successful"
                '''
            }
        }

        
        stage('Build Docker Image') {
            steps {
                sh '''
                    set -e

                    echo "========== PROXY CONFIGURATION =========="
                    env | grep -i proxy

                    HTTP_PROXY_VALUE="${http_proxy:-$HTTP_PROXY}"
                    HTTPS_PROXY_VALUE="${https_proxy:-$HTTPS_PROXY}"
                    NO_PROXY_VALUE="${no_proxy:-$NO_PROXY}"

                    echo "========== VALIDATING PROXY =========="
                    test -n "$HTTP_PROXY_VALUE"
                    test -n "$HTTPS_PROXY_VALUE"

                    echo "========== BUILDING IMAGE =========="

                    docker build --no-cache \
                        --build-arg http_proxy="$HTTP_PROXY_VALUE" \
                        --build-arg https_proxy="$HTTPS_PROXY_VALUE" \
                        --build-arg no_proxy="$NO_PROXY_VALUE" \
                        -t "$FULL_IMAGE" \
                        .
                '''
            }
        }


        stage('Push Image to Harbor') {
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: "${HARBOR_CREDENTIALS}",
                        usernameVariable: 'HARBOR_USER',
                        passwordVariable: 'HARBOR_PASSWORD'
                    )
                ]) {
                    sh '''
                        set +x
                        set -e

                        echo "$HARBOR_PASSWORD" | docker login "$REGISTRY" \
                            --username "$HARBOR_USER" \
                            --password-stdin

                        docker push "$FULL_IMAGE"

                        docker logout "$REGISTRY"
                    '''
                }
            }
        }

        stage('Deploy to UAT') {
            when {
                expression {
                    return params.DEPLOY_TO_UAT
                }
            }

            steps {
                withCredentials([
                    file(
                        credentialsId: "${KUBECONFIG_CREDENTIALS}",
                        variable: 'KUBECONFIG'
                    )
                ]) {
                    sh '''
                        set -e

                        echo "Checking Kubernetes connectivity..."

                        kubectl get deployment "$DEPLOYMENT" \
                            -n "$K8S_NAMESPACE"

                        echo "Deploying image: $FULL_IMAGE"

                        kubectl set image \
                            deployment/"$DEPLOYMENT" \
                            "$CONTAINER_NAME"="$FULL_IMAGE" \
                            -n "$K8S_NAMESPACE"

                        kubectl rollout status \
                            deployment/"$DEPLOYMENT" \
                            -n "$K8S_NAMESPACE" \
                            --timeout=300s
                    '''
                }
            }
        }

        stage('Verify Deployment') {
            when {
                expression {
                    return params.DEPLOY_TO_UAT
                }
            }

            steps {
                withCredentials([
                    file(
                        credentialsId: "${KUBECONFIG_CREDENTIALS}",
                        variable: 'KUBECONFIG'
                    )
                ]) {
                    sh '''
                        set -e

                        echo "Deployment status:"

                        kubectl get deployment "$DEPLOYMENT" \
                            -n "$K8S_NAMESPACE"

                        echo "Running pods:"

                        kubectl get pods \
                            -n "$K8S_NAMESPACE" \
                            -l app=pms-backend \
                            -o wide
                    '''
                }
            }
        }
    }

    post {
        success {
            echo "Pipeline completed successfully. Image: ${env.FULL_IMAGE}"
        }

        failure {
            echo "Pipeline failed. Check the stage logs before retrying."
        }

        always {
            sh '''
                docker logout "$REGISTRY" >/dev/null 2>&1 || true
            '''
            cleanWs()
        }
    }
}
